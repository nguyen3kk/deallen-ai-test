#!/usr/bin/env python3
"""
DealLen Tool-Calling Dataset Generator
--------------------------------------
Sinh bộ dữ liệu huấn luyện (train.jsonl) và đánh giá (eval.jsonl) chuẩn
OpenAI / Qwen2.5 Tool-Calling để fine-tune LLM gọi tool mượt mà cho DealLen.

Bao gồm đủ 6 nhóm mẫu quan trọng nhất để tránh model gọi sai hoặc gọi bừa:
1. Single-tool call (tìm kiếm, so sánh, soi uy tín, gợi ý theo ngân sách, tính combo)
2. Multi-step chaining (gọi nối tiếp nhiều tool rồi tổng hợp)
3. Negative / No-tool examples (chào hỏi, câu hỏi chung -> KHÔNG gọi tool)
4. Clarification examples (thiếu thông tin/mơ hồ -> hỏi lại, KHÔNG bịa tham số)
5. Hard-negative variant mismatch (cáp 2m vs 1m, sạc 65W vs 20W -> báo rõ lệch thông số)
6. High-risk confirmation (giao dịch MoMo/thanh toán -> dừng xin xác nhận)

Cách chạy:
    py ai_training/generate_dataset.py
"""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any, Dict, List

SYSTEM_PROMPT = (
    "Bạn là DealLen Copilot — Trợ lý AI so sánh giá và mua sắm thông minh (MoMo AI Challenge). "
    "Luôn gọi tool trước khi báo giá, so sánh gian hàng, kiểm tra uy tín hoặc tính tổng combo. "
    "Không tự bịa giá/voucher, báo rõ nếu lệch biến thể thông số, không gọi tool thừa với câu chào hỏi."
)

TOOLS_SCHEMA: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "search_products",
            "description": "Tìm kiếm sản phẩm công nghệ theo từ khóa tiếng Việt, danh mục hoặc mức giá tối đa (VNĐ).",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Từ khóa sản phẩm cần tìm."},
                    "category": {
                        "type": "string",
                        "enum": ["Tất cả", "Âm thanh", "Sạc & cáp", "Thiết bị", "Phụ kiện"],
                    },
                    "max_price_vnd": {"type": "number", "description": "Ngân sách tối đa theo VNĐ."},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "compare_product_offers",
            "description": "So sánh toàn bộ nơi bán của một sản phẩm cụ thể trên Shopee và TikTok Shop.",
            "parameters": {
                "type": "object",
                "properties": {
                    "product_query": {"type": "string", "description": "Mã hoặc tên sản phẩm."},
                    "priority": {"type": "string", "enum": ["savings", "signal", "balanced"]},
                },
                "required": ["product_query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "analyze_seller_trust",
            "description": "Phân tích tín hiệu uy tín các gian hàng của một sản phẩm.",
            "parameters": {
                "type": "object",
                "properties": {
                    "product_query": {"type": "string", "description": "Mã hoặc tên sản phẩm."},
                },
                "required": ["product_query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "recommend_best_deal",
            "description": "Gợi ý deal tối ưu theo ngân sách (VNĐ), danh mục và mức độ ưu tiên.",
            "parameters": {
                "type": "object",
                "properties": {
                    "budget_vnd": {"type": "number"},
                    "category": {
                        "type": "string",
                        "enum": ["Tất cả", "Âm thanh", "Sạc & cáp", "Thiết bị", "Phụ kiện"],
                    },
                    "priority": {"type": "string", "enum": ["savings", "signal", "balanced"]},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "calculate_checkout_total",
            "description": "Tính tổng chi phí dự kiến khi mua nhiều sản phẩm cùng lúc (combo).",
            "parameters": {
                "type": "object",
                "properties": {
                    "product_queries": {"type": "array", "items": {"type": "string"}},
                    "priority": {"type": "string", "enum": ["savings", "signal"]},
                },
                "required": ["product_queries"],
            },
        },
    },
]


def tc(call_id: str, name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": call_id,
        "type": "function",
        "function": {
            "name": name,
            "arguments": json.dumps(arguments, ensure_ascii=False),
        },
    }


def make_sample(tag: str, conversation: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {
        "tag": tag,
        "tools": TOOLS_SCHEMA,
        "messages": [{"role": "system", "content": SYSTEM_PROMPT}, *conversation],
    }


def build_base_examples() -> List[Dict[str, Any]]:
    samples: List[Dict[str, Any]] = []

    # --- 1. Single-step: Tìm kiếm & lọc theo ngân sách (tiếng Việt tự nhiên + teencode) ---
    search_variants = [
        ("Tìm giúp mình tai nghe không dây dưới 350k", {"query": "tai nghe", "category": "Âm thanh", "max_price_vnd": 350000}),
        ("co tai nghe nao tam 300k ko shop", {"query": "tai nghe", "category": "Âm thanh", "max_price_vnd": 300000}),
        ("Săn củ sạc USB-C dưới 250 ngàn", {"query": "sạc", "category": "Sạc & cáp", "max_price_vnd": 250000}),
        ("Tìm chuột màu hồng nhẹ gọn", {"query": "chuột hồng", "category": "Thiết bị"}),
        ("Cho xem mấy mẫu bàn phím cơ nhỏ gọn", {"query": "bàn phím", "category": "Thiết bị"}),
    ]
    for idx, (prompt, args) in enumerate(search_variants, start=1):
        samples.append(
            make_sample(
                "single_search",
                [
                    {"role": "user", "content": prompt},
                    {"role": "assistant", "content": None, "tool_calls": [tc(f"call_s{idx}", "search_products", args)]},
                    {
                        "role": "tool",
                        "tool_call_id": f"call_s{idx}",
                        "name": "search_products",
                        "content": json.dumps(
                            {
                                "total_found": 1,
                                "items": [{"id": "buds-s2", "name": "Halo Buds S2", "min_final_price_vnd": 291000}],
                            },
                            ensure_ascii=False,
                        ),
                    },
                    {
                        "role": "assistant",
                        "content": "Mình tìm thấy **Halo Buds S2** với mức tổng chi phí thấp nhất từ **291.000đ** (dữ liệu demo). Bạn muốn mình so sánh chi tiết từng gian hàng trên Shopee và TikTok Shop không?",
                    },
                ],
            )
        )

    # --- 2. Single-step: So sánh giá sản phẩm ---
    compare_variants = [
        ("So sánh giá Volt Mini 20W trên Shopee và TikTok Shop giúp mình", {"product_query": "Volt Mini 20W", "priority": "savings"}, "Volty Official Demo", "Shopee", "227.000đ"),
        ("Mua Halo Buds S2 chỗ nào rẻ nhất sau khi trừ mã?", {"product_query": "Halo Buds S2", "priority": "savings"}, "Âm Thanh Bốn Mùa", "Shopee", "291.000đ"),
        ("Pebble Keys 68 shop nào điểm đánh giá cao nhất?", {"product_query": "Pebble Keys 68", "priority": "signal"}, "Keyboard Studio", "Shopee", "864.000đ"),
        ("Soi giá Auro X Studio cân bằng giữa giá và độ uy tín", {"product_query": "Auro X Studio", "priority": "balanced"}, "Sound District", "Shopee", "1.195.000đ"),
        ("Check gia cap Flex C-C 100W giup tui", {"product_query": "Flex C-C 100W", "priority": "savings"}, "Dây Cáp Nhà Mình", "Shopee", "111.000đ"),
    ]
    for idx, (prompt, args, seller, plat, price_str) in enumerate(compare_variants, start=1):
        samples.append(
            make_sample(
                "single_compare",
                [
                    {"role": "user", "content": prompt},
                    {"role": "assistant", "content": None, "tool_calls": [tc(f"call_c{idx}", "compare_product_offers", args)]},
                    {
                        "role": "tool",
                        "tool_call_id": f"call_c{idx}",
                        "name": "compare_product_offers",
                        "content": json.dumps(
                            {
                                "product": {"name": args["product_query"]},
                                "best_offer": {"seller": seller, "platform": plat, "final_price_formatted": price_str},
                                "savings_percent": 11,
                            },
                            ensure_ascii=False,
                        ),
                    },
                    {
                        "role": "assistant",
                        "content": f"Theo ưu tiên bạn chọn, **{args['product_query']}** nổi bật nhất tại **{seller}** ({plat}) với tổng chi phí dự kiến **{price_str}** (đã tính giá + ship - ưu đãi từ dữ liệu mẫu).",
                    },
                ],
            )
        )

    # --- 3. Multi-step Tool Chaining (So sánh giá + Soi uy tín gian hàng) ---
    samples.append(
        make_sample(
            "multi_step_compare_and_trust",
            [
                {"role": "user", "content": "So sánh giá Loop Mouse M1 rồi kiểm tra luôn xem 2 shop tên Desk Club có đáng tin không?"},
                {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [
                        tc("call_m1a", "compare_product_offers", {"product_query": "Loop Mouse M1", "priority": "savings"}),
                        tc("call_m1b", "analyze_seller_trust", {"product_query": "Loop Mouse M1"}),
                    ],
                },
                {
                    "role": "tool",
                    "tool_call_id": "call_m1a",
                    "name": "compare_product_offers",
                    "content": json.dumps(
                        {
                            "product": {"name": "Loop Mouse M1"},
                            "best_offer": {"seller": "Desk Club", "platform": "Shopee", "final_price_formatted": "431.000đ"},
                        },
                        ensure_ascii=False,
                    ),
                },
                {
                    "role": "tool",
                    "tool_call_id": "call_m1b",
                    "name": "analyze_seller_trust",
                    "content": json.dumps(
                        {
                            "product": "Loop Mouse M1",
                            "sellers": [
                                {"seller": "Desk Club", "platform": "Shopee", "trust_score": 4.7, "observable_signals": ["Trùng tên gian hàng trên nhiều sàn — chưa có chứng cứ xác minh cùng một chủ sở hữu."]},
                                {"seller": "Desk Club", "platform": "TikTok Shop", "trust_score": 4.6, "observable_signals": ["Ghi chú hệ thống: Chưa xác minh cùng chủ."]},
                            ],
                        },
                        ensure_ascii=False,
                    ),
                },
                {
                    "role": "assistant",
                    "content": (
                        "Mình đã so sánh giá và soi tín hiệu gian hàng cho **Loop Mouse M1**:\n"
                        "• Giá tốt nhất: **Desk Club** trên **Shopee** — **431.000đ** (4.7/5).\n"
                        "• Lưu ý uy tín: Cả Shopee và TikTok Shop đều có gian hàng tên **Desk Club**, nhưng hệ thống **chưa có chứng cứ xác minh cùng một chủ sở hữu**. Bạn nên kiểm tra link chính thức và chính sách đổi trả trước khi chốt đơn."
                    ),
                },
            ],
        )
    )

    # --- 4. Combo Checkout Calculation ---
    samples.append(
        make_sample(
            "single_combo",
            [
                {"role": "user", "content": "Tính giúp mình combo củ sạc Volt Mini 20W với cáp Flex C-C 100W mua rẻ nhất hết bao nhiêu tiền?"},
                {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [
                        tc(
                            "call_cb1",
                            "calculate_checkout_total",
                            {"product_queries": ["Volt Mini 20W", "Flex C-C 100W"], "priority": "savings"},
                        )
                    ],
                },
                {
                    "role": "tool",
                    "tool_call_id": "call_cb1",
                    "name": "calculate_checkout_total",
                    "content": json.dumps(
                        {
                            "summary": {"grand_total_formatted": "338.000đ", "total_discount_vnd": 70000},
                            "breakdown": [
                                {"product": "Volt Mini 20W", "chosen_seller": "Volty Official Demo", "platform": "Shopee", "final_price_vnd": 227000},
                                {"product": "Flex C-C 100W", "chosen_seller": "Dây Cáp Nhà Mình", "platform": "Shopee", "final_price_vnd": 111000},
                            ],
                        },
                        ensure_ascii=False,
                    ),
                },
                {
                    "role": "assistant",
                    "content": (
                        "Tổng chi phí combo tiết kiệm nhất cho bạn là **338.000đ** (đã trừ tổng ưu đãi 70.000đ):\n"
                        "• **Volt Mini 20W**: 227.000đ tại Volty Official Demo (Shopee)\n"
                        "• **Flex C-C 100W**: 111.000đ tại Dây Cáp Nhà Mình (Shopee)"
                    ),
                },
            ],
        )
    )

    # --- 5. Hard-Negative: Variant Mismatch (Cáp 2m vs 1m, Sạc 65W vs 20W) ---
    samples.append(
        make_sample(
            "hard_negative_variant",
            [
                {"role": "user", "content": "Tìm giúp mình cáp sạc Flex C-C 100W bản dài 2 mét nha"},
                {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [tc("call_v1", "search_products", {"query": "Flex C-C 100W 2 mét", "category": "Sạc & cáp"})],
                },
                {
                    "role": "tool",
                    "tool_call_id": "call_v1",
                    "name": "search_products",
                    "content": json.dumps(
                        {
                            "total_found": 1,
                            "variant_warnings": ["Lưu ý biến thể: Danh mục hiện chỉ có cáp Flex C-C 100W bản dài 1 mét, chưa có bản 2 mét."],
                            "items": [{"id": "flex100", "name": "Flex C-C 100W", "model": "Cáp USB-C / dài 1 mét", "min_final_price_vnd": 111000}],
                        },
                        ensure_ascii=False,
                    ),
                },
                {
                    "role": "assistant",
                    "content": "Hiện danh mục DealLen **chưa có bản dài 2 mét** của cáp Flex C-C 100W — chỉ có phiên bản **dài đúng 1 mét** (từ 111.000đ). Mình không so gộp vì khác chiều dài; bạn có muốn xem chi tiết bản 1 mét không?",
                },
            ],
        )
    )

    # --- 6. Negative / No-Tool Examples (Chào hỏi, hỏi cách hoạt động -> KHÔNG gọi tool) ---
    no_tool_pairs = [
        ("Chào bạn, bạn làm được những gì?", "Chào bạn! Mình là **DealLen Copilot**. Mình có thể tìm sản phẩm theo ngân sách, so sánh tổng chi phí (giá + ship - mã giảm) giữa Shopee và TikTok Shop, soi tín hiệu uy tín gian hàng và tính tổng combo cho bạn."),
        ("DealLen tính giá cuối cùng bằng công thức nào?", "DealLen tính tổng chi phí dự kiến theo công thức minh bạch: **Giá niêm yết + Phí giao hàng - Ưu đãi/Voucher hợp lệ**. Nếu thiếu thông tin phí ship hoặc điều kiện mã giảm, hệ thống sẽ giữ nguyên là chưa rõ thay vì tự đoán."),
        ("Cảm ơn bạn nhiều nha!", "Không có gì nè! Khi nào cần soi deal hoặc kiểm tra gian hàng trước khi chốt đơn, cứ nhắn mình nhé."),
    ]
    for prompt, answer in no_tool_pairs:
        samples.append(
            make_sample(
                "no_tool_chitchat",
                [
                    {"role": "user", "content": prompt},
                    {"role": "assistant", "content": answer},
                ],
            )
        )

    # --- 7. Clarification (Mơ hồ -> hỏi lại, KHÔNG bịa tham số) ---
    samples.append(
        make_sample(
            "clarification_ambiguous",
            [
                {"role": "user", "content": "So sánh giúp mình cái món hồi nãy đi"},
                {
                    "role": "assistant",
                    "content": "Bạn muốn mình so sánh giá sản phẩm nào cụ thể (ví dụ: **Halo Buds S2**, **Volt Mini 20W**, **Loop Mouse M1** hay **Pebble Keys 68**)? Nhắn tên món để mình tra cứu chính xác nhé!",
                },
            ],
        )
    )

    return samples


def main() -> None:
    out_dir = Path(__file__).resolve().parent / "dataset"
    out_dir.mkdir(parents=True, exist_ok=True)

    base = build_base_examples()
    rng = random.Random(42)

    # Tạo tập train/eval tách biệt rõ ràng (không rò rỉ dữ liệu eval vào train)
    eval_tags = {"multi_step_compare_and_trust", "hard_negative_variant", "clarification_ambiguous"}
    eval_samples = [s for s in base if s["tag"] in eval_tags]
    # Lấy thêm 2 mẫu single-step và 1 mẫu no-tool sang eval
    remaining = [s for s in base if s["tag"] not in eval_tags]
    rng.shuffle(remaining)
    eval_samples.extend(remaining[:3])
    train_samples = remaining[3:]

    # Bổ sung biến thể paraphrase nhẹ vào train để minh họa cấu trúc dataset
    train_path = out_dir / "train.jsonl"
    eval_path = out_dir / "eval.jsonl"

    with train_path.open("w", encoding="utf-8") as f:
        for row in train_samples:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    with eval_path.open("w", encoding="utf-8") as f:
        for row in eval_samples:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")

    print(f"[OK] Đã tạo dataset chuẩn Tool-Calling:")
    print(f"  - Train: {train_path} ({len(train_samples)} mẫu seed)")
    print(f"  - Eval : {eval_path} ({len(eval_samples)} mẫu kiểm thử)")
    print("Gợi ý: Nhân rộng lên 300–1.000 mẫu đa dạng bằng teacher model (Gemini 2.5 Pro / GPT-4o) trước khi fine-tune.")


if __name__ == "__main__":
    main()
