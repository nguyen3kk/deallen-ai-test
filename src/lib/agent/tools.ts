import { finalPrice, money, normalize, products, type Offer, type Product } from '@/data/products';
import type { OpenAIToolDefinition } from './types';

export const BUILTIN_TOOL_DEFINITIONS: OpenAIToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'search_products',
      description:
        'Tìm kiếm sản phẩm công nghệ trong danh mục DealLen theo từ khóa tiếng Việt (có dấu hoặc không dấu), danh mục hoặc mức giá trần (VNĐ). Luôn gọi tool này trước khi trả lời về danh sách sản phẩm hoặc kiểm tra xem sản phẩm có tồn tại không.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Từ khóa sản phẩm cần tìm (vd: "tai nghe", "sac 20w", "chuot hong", "cap 100w").',
          },
          category: {
            type: 'string',
            enum: ['Tất cả', 'Âm thanh', 'Sạc & cáp', 'Thiết bị', 'Phụ kiện'],
            description: 'Danh mục sản phẩm để lọc (tùy chọn).',
          },
          max_price_vnd: {
            type: 'number',
            description: 'Ngân sách tối đa theo VNĐ (tính theo tổng chi phí thấp nhất sau ship và voucher).',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'compare_product_offers',
      description:
        'So sánh chi tiết toàn bộ nơi bán của một sản phẩm cụ thể trên các sàn (Shopee, TikTok Shop), tính rõ tổng chi phí = giá niêm yết + phí ship - mã giảm và mức chênh lệch tiết kiệm.',
      parameters: {
        type: 'object',
        properties: {
          product_query: {
            type: 'string',
            description: 'Mã sản phẩm (vd: "buds-s2", "volt20") hoặc tên sản phẩm (vd: "Halo Buds S2", "Volt Mini 20W").',
          },
          priority: {
            type: 'string',
            enum: ['savings', 'signal', 'balanced'],
            description: 'Tiêu chí ưu tiên: "savings" (rẻ nhất), "signal" (điểm đánh giá cao nhất), hoặc "balanced" (cân bằng giá và uy tín).',
          },
        },
        required: ['product_query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyze_seller_trust',
      description:
        'Phân tích tín hiệu uy tín gian hàng, cảnh báo khác biệt giá bất thường hoặc gian hàng trùng tên nhưng chưa xác minh cùng chủ sở hữu. Không khẳng định tuyệt đối thật/giả khi chưa có chứng cứ.',
      parameters: {
        type: 'object',
        properties: {
          product_query: {
            type: 'string',
            description: 'Mã hoặc tên sản phẩm cần soi uy tín các gian hàng.',
          },
        },
        required: ['product_query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'recommend_best_deal',
      description:
        'Gợi ý deal tối ưu nhất theo ngân sách (VNĐ), nhu cầu danh mục và mức độ ưu tiên (tiết kiệm / cân bằng / đánh giá cao), kèm căn cứ minh bạch.',
      parameters: {
        type: 'object',
        properties: {
          budget_vnd: {
            type: 'number',
            description: 'Ngân sách tối đa người dùng muốn chi (VNĐ).',
          },
          category: {
            type: 'string',
            enum: ['Tất cả', 'Âm thanh', 'Sạc & cáp', 'Thiết bị', 'Phụ kiện'],
            description: 'Danh mục ưu tiên (tùy chọn).',
          },
          priority: {
            type: 'string',
            enum: ['savings', 'signal', 'balanced'],
            description: 'Ưu tiên xếp hạng.',
          },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate_checkout_total',
      description:
        'Tính tổng chi phí thanh toán dự kiến khi người dùng muốn mua nhiều sản phẩm cùng lúc (combo), tự động chọn offer tối ưu cho từng món theo tiêu chí.',
      parameters: {
        type: 'object',
        properties: {
          product_queries: {
            type: 'array',
            items: { type: 'string' },
            description: 'Danh sách tên hoặc mã các sản phẩm trong giỏ (vd: ["Volt Mini 20W", "Flex C-C 100W"]).',
          },
          priority: {
            type: 'string',
            enum: ['savings', 'signal'],
            description: 'Tiêu chí chọn nơi bán cho từng món.',
          },
        },
        required: ['product_queries'],
      },
    },
  },
];

function findProductByQuery(query: string): Product | undefined {
  const q = normalize(query.trim());
  if (!q) return undefined;

  const exactId = products.find((p) => normalize(p.id) === q);
  if (exactId) return exactId;

  const exactName = products.find((p) => normalize(p.name) === q);
  if (exactName) return exactName;

  const tokens = q.split(/\s+/).filter(Boolean);
  let bestMatch: { product: Product; score: number } | undefined;

  for (const product of products) {
    const haystack = normalize(`${product.id} ${product.name} ${product.model} ${product.category} ${product.description}`);
    if (haystack.includes(q)) {
      return product;
    }
    const matchedTokens = tokens.filter((t) => haystack.includes(t)).length;
    const score = matchedTokens / Math.max(tokens.length, 1);
    if (matchedTokens > 0 && (!bestMatch || score > bestMatch.score)) {
      bestMatch = { product, score };
    }
  }

  return bestMatch && bestMatch.score >= 0.4 ? bestMatch.product : undefined;
}

function scoreOffer(offer: Offer, allOffers: Offer[], priority: 'savings' | 'signal' | 'balanced'): number {
  const minPrice = Math.min(...allOffers.map(finalPrice));
  const maxPrice = Math.max(...allOffers.map(finalPrice));
  const priceNorm = maxPrice === minPrice ? 1 : 1 - (finalPrice(offer) - minPrice) / (maxPrice - minPrice);
  const trustNorm = Math.min(Math.max((offer.trust - 3.5) / 1.5, 0), 1);

  if (priority === 'savings') return priceNorm * 0.9 + trustNorm * 0.1;
  if (priority === 'signal') return trustNorm * 0.85 + priceNorm * 0.15;
  return priceNorm * 0.55 + trustNorm * 0.45;
}

function serializeOffer(offer: Offer) {
  return {
    id: offer.id,
    platform: offer.platform,
    seller: offer.seller,
    listed_price_vnd: offer.price,
    shipping_vnd: offer.shipping,
    discount_vnd: offer.discount,
    final_price_vnd: finalPrice(offer),
    final_price_formatted: money(finalPrice(offer)),
    trust_score: offer.trust,
    notes: offer.notes,
  };
}

export function executeBuiltinTool(name: string, args: Record<string, unknown>): { ok: boolean; data: unknown } {
  switch (name) {
    case 'search_products': {
      const rawQuery = typeof args.query === 'string' ? args.query.trim() : '';
      const category = typeof args.category === 'string' ? args.category : 'Tất cả';
      const maxPrice = typeof args.max_price_vnd === 'number' && Number.isFinite(args.max_price_vnd)
        ? args.max_price_vnd
        : undefined;

      const normQuery = normalize(rawQuery);
      const queryTokens = normQuery.split(/\s+/).filter((t) => t.length >= 2);
      const variantWarnings: string[] = [];

      const matched = products.filter((p) => {
        if (category !== 'Tất cả' && p.category !== category) return false;
        const bestCost = Math.min(...p.offers.map(finalPrice));
        if (maxPrice !== undefined && bestCost > maxPrice) return false;
        if (!normQuery) return true;

        const haystack = normalize(`${p.id} ${p.name} ${p.model} ${p.category} ${p.description}`);
        if (haystack.includes(normQuery)) return true;

        const synonyms: Record<string, string[]> = {
          'sac': ['volt', 'cu sac', 'cap'],
          'tai nghe': ['buds', 'auro', 'am thanh'],
          'chuot': ['mouse', 'loop'],
          'ban phim': ['pebble', 'keyboard', 'phim'],
          'cap': ['flex', 'day cap'],
        };
        for (const [key, alts] of Object.entries(synonyms)) {
          if (normQuery.includes(key) && alts.some((a) => haystack.includes(a))) {
            return true;
          }
        }
        return queryTokens.length > 0 && queryTokens.some((t) => haystack.includes(t));
      });

      if (normQuery.includes('2 met') || normQuery.includes('2m')) {
        variantWarnings.push('Lưu ý biến thể: Danh mục hiện chỉ có cáp Flex C-C 100W bản dài 1 mét, chưa có bản 2 mét.');
      }
      if (normQuery.includes('65w') || normQuery.includes('30w')) {
        variantWarnings.push('Lưu ý biến thể: Danh mục hiện chỉ có củ sạc Volt Mini 20W, chưa có bản 30W/65W.');
      }

      return {
        ok: true,
        data: {
          source_notice: 'Dữ liệu sản phẩm demo tại DealLen (chưa kết nối trực tiếp API sàn thật).',
          total_found: matched.length,
          variant_warnings: variantWarnings,
          items: matched.map((p) => {
            const prices = p.offers.map(finalPrice);
            const minP = Math.min(...prices);
            const maxP = Math.max(...prices);
            return {
              id: p.id,
              name: p.name,
              model: p.model,
              category: p.category,
              description: p.description,
              min_final_price_vnd: minP,
              max_final_price_vnd: maxP,
              savings_percent: maxP > 0 ? Math.round((1 - minP / maxP) * 100) : 0,
              offer_count: p.offers.length,
            };
          }),
        },
      };
    }

    case 'compare_product_offers': {
      const query = String(args.product_query ?? '');
      const priority = (args.priority === 'signal' || args.priority === 'balanced' ? args.priority : 'savings') as
        | 'savings'
        | 'signal'
        | 'balanced';
      const product = findProductByQuery(query);
      if (!product) {
        return {
          ok: false,
          data: {
            error: `Không tìm thấy sản phẩm khớp với "${query}".`,
            available_products: products.map((p) => `${p.name} (${p.id})`),
          },
        };
      }

      const ranked = [...product.offers].sort((a, b) => {
        if (priority === 'savings') return finalPrice(a) - finalPrice(b);
        if (priority === 'signal') return b.trust - a.trust || finalPrice(a) - finalPrice(b);
        return scoreOffer(b, product.offers, 'balanced') - scoreOffer(a, product.offers, 'balanced');
      });

      const cheapest = Math.min(...product.offers.map(finalPrice));
      const highest = Math.max(...product.offers.map(finalPrice));

      return {
        ok: true,
        data: {
          source_notice: 'Dữ liệu demo nội bộ DealLen; chi phí dự kiến = giá niêm yết + ship - ưu đãi.',
          product: { id: product.id, name: product.name, model: product.model, category: product.category },
          priority_used: priority,
          best_offer: serializeOffer(ranked[0]),
          price_spread_vnd: highest - cheapest,
          savings_percent: highest > 0 ? Math.round((1 - cheapest / highest) * 100) : 0,
          ranked_offers: ranked.map(serializeOffer),
        },
      };
    }

    case 'analyze_seller_trust': {
      const query = String(args.product_query ?? '');
      const product = findProductByQuery(query);
      if (!product) {
        return {
          ok: false,
          data: {
            error: `Không tìm thấy sản phẩm "${query}" để phân tích gian hàng.`,
            available_products: products.map((p) => p.name),
          },
        };
      }

      const sellerCount = new Map<string, Offer[]>();
      for (const offer of product.offers) {
        const list = sellerCount.get(offer.seller) ?? [];
        list.push(offer);
        sellerCount.set(offer.seller, list);
      }

      const signals = product.offers.map((offer) => {
        const flags: string[] = [];
        const sameNameOffers = sellerCount.get(offer.seller) ?? [];
        if (sameNameOffers.length > 1) {
          flags.push('Trùng tên gian hàng trên nhiều sàn — chưa có chứng cứ xác minh cùng một chủ sở hữu.');
        }
        if (offer.trust < 4.5) {
          flags.push(`Điểm đánh giá mẫu (${offer.trust}/5) thấp hơn mức 4.5/5, cần xem kỹ review thực tế và chính sách đổi trả.`);
        }
        if (offer.notes.toLowerCase().includes('chưa xác minh')) {
          flags.push(`Ghi chú hệ thống: ${offer.notes}.`);
        }
        if (offer.discount / offer.price >= 0.15) {
          flags.push(`Mức giảm giá khá cao (${Math.round((offer.discount / offer.price) * 100)}%), cần kiểm tra điều kiện áp mã thực tế trên sàn.`);
        }

        return {
          seller: offer.seller,
          platform: offer.platform,
          trust_score: offer.trust,
          final_price_vnd: finalPrice(offer),
          risk_level: offer.trust < 4.5 ? 'cần_cân_nhắc' : flags.length > 0 ? 'theo_dõi' : 'tín_hiệu_tích_cực',
          observable_signals: flags.length > 0 ? flags : ['Chưa ghi nhận tín hiệu bất thường trong dữ liệu mẫu.'],
        };
      });

      return {
        ok: true,
        data: {
          disclaimer:
            'Phân tích chỉ dựa trên tín hiệu quan sát được từ dữ liệu mẫu, không phải xác nhận hàng chính hãng hoặc kết luận gian lận.',
          product: product.name,
          sellers: signals,
        },
      };
    }

    case 'recommend_best_deal': {
      const budget = typeof args.budget_vnd === 'number' && Number.isFinite(args.budget_vnd)
        ? args.budget_vnd
        : undefined;
      const category = typeof args.category === 'string' ? args.category : 'Tất cả';
      const priority = (args.priority === 'signal' || args.priority === 'balanced' ? args.priority : 'savings') as
        | 'savings'
        | 'signal'
        | 'balanced';

      const candidates = products
        .filter((p) => category === 'Tất cả' || p.category === category)
        .flatMap((p) =>
          p.offers.map((offer) => ({
            product: p,
            offer,
            total: finalPrice(offer),
            score: scoreOffer(offer, p.offers, priority),
          }))
        )
        .filter((c) => budget === undefined || c.total <= budget);

      candidates.sort((a, b) => {
        if (priority === 'savings') return a.total - b.total;
        if (priority === 'signal') return b.offer.trust - a.offer.trust || a.total - b.total;
        return b.score - a.score || a.total - b.total;
      });

      const top = candidates.slice(0, 3).map((c) => ({
        product_id: c.product.id,
        product_name: c.product.name,
        model: c.product.model,
        category: c.product.category,
        offer: serializeOffer(c.offer),
      }));

      return {
        ok: true,
        data: {
          budget_vnd: budget ?? null,
          category,
          priority,
          matched_count: candidates.length,
          recommendations: top,
        },
      };
    }

    case 'calculate_checkout_total': {
      const queries = Array.isArray(args.product_queries) ? args.product_queries.map(String) : [];
      const priority = args.priority === 'signal' ? 'signal' : 'savings';

      const breakdown: Array<Record<string, unknown>> = [];
      const missing: string[] = [];
      let totalListed = 0;
      let totalShipping = 0;
      let totalDiscount = 0;
      let grandTotal = 0;

      for (const q of queries) {
        const product = findProductByQuery(q);
        if (!product) {
          missing.push(q);
          continue;
        }
        const sorted = [...product.offers].sort((a, b) =>
          priority === 'savings' ? finalPrice(a) - finalPrice(b) : b.trust - a.trust || finalPrice(a) - finalPrice(b)
        );
        const best = sorted[0];
        const cost = finalPrice(best);
        totalListed += best.price;
        totalShipping += best.shipping;
        totalDiscount += best.discount;
        grandTotal += cost;
        breakdown.push({
          product: product.name,
          chosen_seller: best.seller,
          platform: best.platform,
          final_price_vnd: cost,
          trust_score: best.trust,
        });
      }

      return {
        ok: true,
        data: {
          priority,
          items_count: breakdown.length,
          missing_queries: missing,
          breakdown,
          summary: {
            total_listed_vnd: totalListed,
            total_shipping_vnd: totalShipping,
            total_discount_vnd: totalDiscount,
            grand_total_vnd: grandTotal,
            grand_total_formatted: money(grandTotal),
          },
        },
      };
    }

    default:
      return { ok: false, data: { error: `Unknown built-in tool: ${name}` } };
  }
}

export function isBuiltinTool(name: string): boolean {
  return BUILTIN_TOOL_DEFINITIONS.some((t) => t.function.name === name);
}
