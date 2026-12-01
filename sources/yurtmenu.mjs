// yurtmenu.net — il sayfalarında menü yok; menüler sayfaya sitenin /api/ adresinden yükleniyor
// ve robots.txt /api/'yi botlara kapatıyor. Bu yüzden bilerek kullanılmıyor (hiç istek atılmaz).
export const source = {
  id: 'yurtmenu',
  name: 'yurtmenu.net',
  homepage: 'https://yurtmenu.net',
  async collect() {
    return {
      status: 'disabled',
      records: [],
      rejected: 0,
      problems: [],
      notes: ['Menüler sitenin /api/ adresinden yükleniyor ve robots.txt bu adresi botlara kapatıyor; kullanılmıyor.'],
    };
  },
};
