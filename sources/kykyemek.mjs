// kykyemek.com — menü adresi tanımadığı isteklere 401 veriyor (giriş/anahtar istiyor).
// Verisi kepce.org ve kyk-yemek-api üzerinden zaten geliyor. Şimdilik sadece yoklanır.
import { probeSource } from './_probe.mjs';

export const source = probeSource({
  id: 'kykyemek',
  name: 'kykyemek.com',
  homepage: 'https://kykyemek.com',
  probeUrl: 'https://kykyemek.com/Menu/GetDailyMenu/Ankara?city=Ankara&mealType=false&hidePast=false&monthShift=0',
  accept: 'application/json',
  delays: { 'kykyemek.com': 3000 },
  note: 'Bu sitenin verisi kepce.org ve kyk-yemek-api üzerinden alınıyor.',
});
