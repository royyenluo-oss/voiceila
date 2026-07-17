export type PlacePickResult = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  province?: string;
  city?: string;
  district?: string;
};

export const CITY_OPTIONS = ["上海", "北京", "广州", "深圳", "杭州", "成都", "南京", "武汉", "重庆", "苏州"];

export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  上海: { lat: 31.230416, lng: 121.473701 },
  北京: { lat: 39.904211, lng: 116.407394 },
  广州: { lat: 23.129163, lng: 113.264435 },
  深圳: { lat: 22.543099, lng: 114.057868 },
  杭州: { lat: 30.274084, lng: 120.15507 },
  成都: { lat: 30.572815, lng: 104.066801 },
  南京: { lat: 32.060255, lng: 118.796877 },
  武汉: { lat: 30.592849, lng: 114.305539 },
  重庆: { lat: 29.56301, lng: 106.551556 },
  苏州: { lat: 31.298886, lng: 120.585316 },
};
