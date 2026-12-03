export type Category = 'Âm thanh' | 'Sạc & cáp' | 'Thiết bị' | 'Phụ kiện';
export type ArtworkKind = 'buds' | 'charger' | 'mouse' | 'cable' | 'keyboard' | 'headphones';

export interface Offer {
  id: string;
  platform: 'Shopee' | 'TikTok Shop';
  seller: string;
  price: number;
  shipping: number;
  discount: number;
  trust: number;
  notes: string;
}
export interface Product {
  id: string;
  name: string;
  model: string;
  category: Category;
  artwork: ArtworkKind;
  color: string;
  label: string;
  description: string;
  offers: Offer[];
}

export const products: Product[] = [
  {
    id: 'buds-s2', name: 'Halo Buds S2', model: 'Tai nghe Bluetooth / bản S2',
    category: 'Âm thanh', artwork: 'buds', color: 'peach', label: 'SOI GIÁ HOT',
    description: 'Tai nghe không dây nhỏ gọn, hộp sạc mini và thiết kế trẻ trung.',
    offers: [
      { id:'o1', platform:'Shopee', seller:'Âm Thanh Bốn Mùa', price:329000, shipping:22000, discount:60000, trust:4.7, notes:'Mã giảm demo 60.000đ' },
      { id:'o2', platform:'TikTok Shop', seller:'Âm Thanh Bốn Mùa', price:299000, shipping:25000, discount:15000, trust:4.5, notes:'Ưu đãi demo 15.000đ' },
      { id:'o3', platform:'Shopee', seller:'Góc Công Nghệ', price:315000, shipping:30000, discount:18000, trust:4.8, notes:'Gian hàng demo' },
    ],
  },
  {
    id: 'volt20', name: 'Volt Mini 20W', model: 'Củ sạc USB-C / 20W',
    category: 'Sạc & cáp', artwork: 'charger', color: 'lemon', label: 'GIÁ XINH',
    description: 'Sạc gọn cho điện thoại, một cổng USB-C và công suất 20W.',
    offers: [
      {id:'o4', platform:'Shopee', seller:'Volty Official Demo', price:249000, shipping:18000, discount:40000, trust:4.9, notes:'Đã trừ voucher demo'},
      {id:'o5', platform:'TikTok Shop', seller:'Điện tử Gogo', price:219000, shipping:30000, discount:10000, trust:4.5, notes:'Khác người bán'},
      {id:'o6', platform:'Shopee', seller:'Tiệm Phụ Kiện Xinh', price:239000, shipping:16000, discount:15000, trust:4.6, notes:'Giá demo'},
    ],
  },
  {
    id: 'loop-m1', name: 'Loop Mouse M1', model: 'Chuột không dây / màu hồng',
    category: 'Thiết bị', artwork: 'mouse', color: 'lavender', label: 'NEW DROP',
    description: 'Chuột không dây dáng dẹt, tiếng click êm và dễ mang theo.',
    offers: [
      {id:'o7', platform:'Shopee', seller:'Desk Club', price:459000, shipping:22000, discount:50000, trust:4.7, notes:'Giá demo'},
      {id:'o8', platform:'TikTok Shop', seller:'Desk Club', price:445000, shipping:25000, discount:10000, trust:4.6, notes:'Chưa xác minh cùng chủ'},
      {id:'o9', platform:'Shopee', seller:'WorkSpace Corner', price:429000, shipping:28000, discount:18000, trust:4.8, notes:'Giá demo'},
    ],
  },
  {
    id: 'flex100', name: 'Flex C-C 100W', model: 'Cáp USB-C / dài 1 mét',
    category: 'Sạc & cáp', artwork: 'cable', color: 'mint', label: 'NHỎ MÀ CHẤT',
    description: 'Cáp bọc dù hỗ trợ sạc USB-C, phiên bản dài đúng 1 mét.',
    offers: [
      {id:'o10', platform:'Shopee', seller:'Dây Cáp Nhà Mình', price:119000, shipping:22000, discount:30000, trust:4.5, notes:'Giá demo'},
      {id:'o11', platform:'TikTok Shop', seller:'Dây Cáp Nhà Mình', price:105000, shipping:18000, discount:5000, trust:4.3, notes:'Giá demo'},
      {id:'o12', platform:'Shopee', seller:'Sạc Ngon', price:110000, shipping:26000, discount:10000, trust:4.8, notes:'Giá demo'},
    ],
  },
  {
    id: 'pebble68', name: 'Pebble Keys 68', model: 'Bàn phím cơ / 68 phím',
    category: 'Thiết bị', artwork: 'keyboard', color: 'ice', label: 'DEAL CÓ GU',
    description: 'Bàn phím layout nhỏ gọn với phối màu pastel và kết nối USB-C.',
    offers: [
      {id:'o13', platform:'Shopee', seller:'Bàn Phím Vui', price:879000, shipping:35000, discount:75000, trust:4.8, notes:'Giá demo'},
      {id:'o14', platform:'TikTok Shop', seller:'Bàn Phím Vui', price:850000, shipping:29000, discount:20000, trust:4.6, notes:'Giá demo'},
      {id:'o15', platform:'Shopee', seller:'Keyboard Studio', price:845000, shipping:34000, discount:15000, trust:4.9, notes:'Giá demo'},
    ],
  },
  {
    id: 'auro-x', name: 'Auro X Studio', model: 'Tai nghe chụp tai / chống ồn',
    category: 'Âm thanh', artwork: 'headphones', color: 'rose', label: 'ĐÁNG NGÓ',
    description: 'Tai nghe over-ear êm tai với đệm mềm và phong cách tối giản.',
    offers: [
      {id:'o16', platform:'Shopee', seller:'Sound District', price:1290000, shipping:35000, discount:130000, trust:4.9, notes:'Giá demo'},
      {id:'o17', platform:'TikTok Shop', seller:'Music Every Day', price:1250000, shipping:30000, discount:65000, trust:4.4, notes:'Giá demo'},
      {id:'o18', platform:'Shopee', seller:'Audio Mood', price:1220000, shipping:25000, discount:45000, trust:4.7, notes:'Giá demo'},
    ],
  },
];

export const finalPrice = (offer: Offer) => offer.price + offer.shipping - offer.discount;
export const money = (value: number) => new Intl.NumberFormat('vi-VN', {style:'currency', currency:'VND', maximumFractionDigits:0}).format(value);
export const normalize = (input: string) => input.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g,'d');
