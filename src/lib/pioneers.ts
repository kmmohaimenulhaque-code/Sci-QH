import type { LangCode } from "./i18n";

export interface Pioneer {
  id: string;
  scienceIds: string[];
  name: string;
  faName: string;
  era: string;
  noteEn: string;
  noteFa: string;
  source: string;
}

/**
 * Attributed historical scholar context (no superlatives like "invented" or
 * "father of", no Maryam al-Asturlabi, neutral city/era framing).
 */
export const PIONEERS: Pioneer[] = [
  {
    id: "ibn-al-haytham",
    scienceIds: ["physics", "neuroscience"],
    name: "Ibn al-Haytham",
    faName: "ابن هیثم",
    era: "Basra & Cairo, c. 965–1040 CE",
    noteEn: "In Kitab al-Manazir (Book of Optics), he investigated light rays, camera obscura, and visual perception through controlled experiments.",
    noteFa: "در کتاب المناظر، او پرتوهای نور، اتاقک تاریک و ادراک بینایی را از راه آزمایش‌های سنجیده بررسی کرد.",
    source: "Kitab al-Manazir (Book of Optics)",
  },
  {
    id: "al-khwarizmi",
    scienceIds: ["mathematics", "computer-science"],
    name: "Al-Khwarizmi",
    faName: "خوارزمی",
    era: "Baghdad, c. 780–850 CE",
    noteEn: "In al-Kitab al-Mukhtasar fi Hisab al-Jabr wal-Muqabala, he systematised linear and quadratic equation-solving methods.",
    noteFa: "در کتاب المختصر فی حساب الجبر والمقابلة، او روش‌های نظام‌مند حل معادلات خطی و درجه دوم را تدوین کرد.",
    source: "Al-Jabr wal-Muqabala",
  },
  {
    id: "al-biruni",
    scienceIds: ["astronomy", "geology", "chemistry"],
    name: "Al-Biruni",
    faName: "ابوریحان بیرونی",
    era: "Khwarazm & Ghazna, c. 973–1048 CE",
    noteEn: "In al-Qanun al-Mas'udi and Tahdid Nihayat al-Amakin, he calculated Earth's radius trigonometrically from a mountain peak and measured mineral specific gravities.",
    noteFa: "در قانون مسعودی و تحدید نهایات الاماکن، او شعاع زمین را با مثلثات از فراز کوه محاسبه کرد و چگالی ویژه کانی‌ها را سنجید.",
    source: "Al-Qanun al-Mas'udi; Kitab al-Jamahir",
  },
  {
    id: "ibn-sina",
    scienceIds: ["medicine", "psychology", "geology"],
    name: "Ibn Sina",
    faName: "ابن‌سینا",
    era: "Bukhara & Isfahan, c. 980–1037 CE",
    noteEn: "In al-Qanun fi al-Tibb and Kitab al-Shifa, he synthesised clinical observation, quarantine-era contagion notes, and strata formation.",
    noteFa: "در قانون فی الطب و کتاب الشفاء، او مشاهده بالینی، یادداشت‌های سرایت بیماری و شکل‌گیری لایه‌های زمین را گردآوری کرد.",
    source: "Al-Qanun fi al-Tibb; Kitab al-Shifa",
  },
  {
    id: "ibn-al-nafis",
    scienceIds: ["biology", "medicine"],
    name: "Ibn al-Nafis",
    faName: "ابن نفیس",
    era: "Damascus & Cairo, c. 1213–1288 CE",
    noteEn: "In Sharh Tashrih al-Qanun, he described pulmonary transit of blood between the right and left ventricles via the lungs.",
    noteFa: "در شرح تشریح القانون، او گذر ریوی خون میان بطن راست و چپ از راه شش‌ها را توصیف کرد.",
    source: "Sharh Tashrih al-Qanun",
  },
  {
    id: "al-tusi",
    scienceIds: ["astronomy", "mathematics", "engineering"],
    name: "Nasir al-Din al-Tusi",
    faName: "نصیرالدین طوسی",
    era: "Maragheh, c. 1201–1274 CE",
    noteEn: "In al-Tadhkira fi 'Ilm al-Hay'a, he formulated the geometric Tusi-couple and directed planetary observations at Maragheh Observatory.",
    noteFa: "در التذکرة فی علم الهیئة، او جفت طوسی هندسی را صورت‌بندی کرد و رصدهای سیاره‌ای رصدخانه مراغه را هدایت نمود.",
    source: "Al-Tadhkira fi 'Ilm al-Hay'a",
  },
];

export function pioneersForScience(scienceId: string): Pioneer[] {
  return PIONEERS.filter((p) => p.scienceIds.includes(scienceId));
}

export function pioneerNote(p: Pioneer, lang: LangCode): string {
  return lang === "fa" ? p.noteFa : p.noteEn;
}
