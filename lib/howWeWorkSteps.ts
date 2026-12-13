export type HowWeWorkStep = {
  title: string;
  text: string;
};

/** Колажі блоку «Як ми працюємо?» */
export const HOW_WE_WORK_IMAGE_TOP =
  "/images/pages/SaveClip.App_475731405_17866766751312501_8653753879134947807_n.jpg";

export const HOW_WE_WORK_IMAGE_BOTTOM =
  "/images/pages/SaveClip.App_625200516_18080717486217359_7244405547829994440_n.jpg";

/** Тексти блоку «Як ми працюємо?» на головній */
export const HOW_WE_WORK_STEPS_TOP: HowWeWorkStep[] = [
  {
    title: "Обери свій стиль",
    text: "Переглянь каталог 13pm tactic або напиши нам у direct @13pm.ua — допоможемо підібрати модель, розмір і лінійку: ALPHA, BRAVO чи DELTA.",
  },
  {
    title: "Оформлення замовлення",
    text: "Додай товар у кошик на сайті або замов через соцмережі. Підтверджуємо наявність, уточнюємо деталі доставки та оплати.",
  },
  {
    title: "Виробництво та контроль якості",
    text: "Кожна одиниця проходить перевірку на нашому виробництві в Україні. Ми відповідаємо за крій, міцність швів і відповідність заявленим характеристикам.",
  },
];

export const HOW_WE_WORK_STEPS_BOTTOM: HowWeWorkStep[] = [
  {
    title: "Надійна доставка",
    text: "Пакуємо замовлення акуратно та відправляємо Новою Поштою по Україні та за кордон. По Україні — зазвичай 1–3 дні.",
  },
  {
    title: "Підтримка після покупки",
    text: "Залишаємось на звʼязку в Instagram @13pm.ua та TikTok @13pm.tactic. Якщо виникнуть питання щодо розміру, догляду чи обміну — звертайся до нас.",
  },
];

export const HOW_WE_WORK_STEPS: HowWeWorkStep[] = [
  ...HOW_WE_WORK_STEPS_TOP,
  ...HOW_WE_WORK_STEPS_BOTTOM,
];
