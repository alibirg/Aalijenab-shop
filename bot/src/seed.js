// Seed data copied from the Python bot package (products.json /
// announcement.json). Used only on first run, when KV is empty.
export const SEED_CATALOG = {
 "categories": [
  {
   "id": "chandelier",
   "name": "لوستر"
  },
  {
   "id": "lamp",
   "name": "آباژور"
  },
  {
   "id": "painting",
   "name": "تابلو"
  },
  {
   "id": "clock",
   "name": "ساعت دیواری"
  },
  {
   "id": "statue",
   "name": "مجسمه کوچک"
  }
 ],
 "discount_codes": {
  "AALI20": 20,
  "WELCOME10": 10,
  "ABB1234": 10
 },
 "products": [
  {
   "category": "chandelier",
   "description": "۶ شاخه، نور گرم",
   "id": "ch1",
   "name": "لوستر کریستالی نمونه",
   "old_price": 23125000,
   "photo_url": "https://wac-schonbek.s3.amazonaws.com/TOP_PROD_IMAGE/CM8319N-401R_IMRO_1.jpg",
   "photo_urls": [
    "https://wac-schonbek.s3.amazonaws.com/TOP_PROD_IMAGE/CM8319N-401R_IMRO_1.jpg",
    "https://litfur.com/wp-content/uploads/2026/10/chnadeliers.png",
    "https://thai.modern-pendantlighting.com/photo/pl29851148-luxury_modern_chandeliers_high_quality_hanging_decorative_crystal_lighting_chandeliers_pendant_lights.jpg"
   ],
   "price_toman": 18500000,
   "stock": 5,
   "reviews": [
    {
     "name": "سارا محمدی",
     "stars": 5,
     "text": "نورش خیلی گرم و قشنگه، پذیرایی رو کامل عوض کرد.",
     "sample": true
    },
    {
     "name": "رضا کریمی",
     "stars": 5,
     "text": "کیفیت ساختش خوبه و نصبش هم راحت بود.",
     "sample": true
    }
   ]
  },
  {
   "category": "chandelier",
   "description": "بدنه مشکی و طلایی",
   "id": "ch2",
   "name": "لوستر مدرن نمونه",
   "photo_url": "https://images-na.ssl-images-amazon.com/images/I/61MMeU7KrAL.jpg",
   "photo_urls": [
    "https://images-na.ssl-images-amazon.com/images/I/61MMeU7KrAL.jpg",
    "https://www.lonzodesign.com/media/product/184/image/2024/09/19/e476ed23fd6aa937a134e79b06d9a95d.jpg",
    "https://www.yinako.com/media/product/512/image/2024/12/26/05dcc16d79d173e2b120bdce330e62d0.jpg"
   ],
   "price_toman": 12900000,
   "stock": 0,
   "reviews": [
    {
     "name": "مریم احمدی",
     "stars": 5,
     "text": "نورش خیلی گرم و قشنگه، پذیرایی رو کامل عوض کرد.",
     "sample": true
    },
    {
     "name": "امیر حسینی",
     "stars": 4,
     "text": "کیفیت ساختش خوبه و نصبش هم راحت بود.",
     "sample": true
    },
    {
     "name": "زهرا رضایی",
     "stars": 5,
     "text": "دقیقاً مثل عکس بود، از خریدم راضی‌ام.",
     "sample": true
    }
   ]
  },
  {
   "category": "lamp",
   "description": "پایه چوبی",
   "id": "la1",
   "name": "آباژور رومیزی نمونه",
   "photo_url": "https://www.villenas.com/media/product/458/image/2024/09/25/ae3fcf3ff7a61c0842695d19c25b17d0.jpg",
   "photo_urls": [
    "https://www.villenas.com/media/product/458/image/2024/09/25/ae3fcf3ff7a61c0842695d19c25b17d0.jpg",
    "https://kiraaateliers.com/wp-content/uploads/2026/06/Untitled-design-69.png",
    "https://www.spocket.co/dropship/home-garden-furniture/natural-wod-circular-block-table-lamp/images/natural-wood-circular-block-lamp_5.jpg"
   ],
   "price_toman": 2400000,
   "stock": 12,
   "reviews": [
    {
     "name": "زهرا رضایی",
     "stars": 5,
     "text": "نور ملایمی داره و برای کنار تخت عالیه.",
     "sample": true
    },
    {
     "name": "محمد صادقی",
     "stars": 4,
     "text": "ظاهرش شیک و جنسش باکیفیته.",
     "sample": true
    }
   ]
  },
  {
   "category": "lamp",
   "description": "نور قابل تنظیم",
   "id": "la2",
   "name": "آباژور ایستاده نمونه",
   "photo_url": "https://www.vidilion.com/media/product/289/image/2024/04/23/a0abf0bdb41870b72263638d0ac52c4c.jpg",
   "photo_urls": [
    "https://www.vidilion.com/media/product/289/image/2024/04/23/a0abf0bdb41870b72263638d0ac52c4c.jpg",
    "https://huanchenlighting.com/assets/floor-lamp-bottom-trimmed-070.jpg",
    "https://cdn.freepicturecdn.com/image1/product/47/image/2024/04/02/2cd5f313af94c2a29192f29c57a051b9.jpg"
   ],
   "price_toman": 4800000,
   "stock": 3,
   "reviews": [
    {
     "name": "فاطمه موسوی",
     "stars": 5,
     "text": "نور ملایمی داره و برای کنار تخت عالیه.",
     "sample": true
    },
    {
     "name": "حسین نجفی",
     "stars": 5,
     "text": "ظاهرش شیک و جنسش باکیفیته.",
     "sample": true
    },
    {
     "name": "نگار کاظمی",
     "stars": 4,
     "text": "بسته‌بندی خوبی داشت و سالم رسید.",
     "sample": true
    }
   ]
  },
  {
   "category": "painting",
   "description": "قاب طلایی",
   "id": "pa1",
   "name": "تابلوی نمونه ۱",
   "old_price": 4000000,
   "photo_url": "https://sittinprettybymyleen.com/cdn/shop/files/file_000000003f58820ebab757a9aaaea804.png?v=1788904467&width=500",
   "photo_urls": [
    "https://sittinprettybymyleen.com/cdn/shop/files/file_000000003f58820ebab757a9aaaea804.png?v=1788904467&width=500",
    "https://i.etsystatic.com/45435397/r/il/bfdb77/5738290488/il_680x540.5738290488_q789.jpg",
    "https://i.etsystatic.com/63088484/r/il/649ba6/8300922315/il_1588xN.8300922315_murj.jpg"
   ],
   "price_toman": 3200000,
   "stock": 8,
   "reviews": [
    {
     "name": "نگار کاظمی",
     "stars": 5,
     "text": "رنگ‌هاش زنده‌ست و روی دیوار خیلی قشنگ شد.",
     "sample": true
    },
    {
     "name": "علی مرادی",
     "stars": 4,
     "text": "کیفیت چاپ و قابش از انتظارم بهتر بود.",
     "sample": true
    }
   ]
  },
  {
   "category": "painting",
   "description": "سه‌تکه",
   "id": "pa2",
   "name": "تابلوی نمونه ۲",
   "photo_url": "https://s13emagst.akamaized.net/products/86118/86117887/images/res_fd5046b409032587ef4cf4c16a555e80.jpg",
   "photo_urls": [
    "https://s13emagst.akamaized.net/products/86118/86117887/images/res_fd5046b409032587ef4cf4c16a555e80.jpg",
    "https://s13emagst.akamaized.net/products/86119/86118712/images/res_3ac1fca3d51a291fd8cd1c2b0d702bf0.jpg",
    "https://i.etsystatic.com/19532928/r/il/8465e4/5997094928/il_1588xN.5997094928_8v8c.jpg"
   ],
   "price_toman": 5600000,
   "stock": 2,
   "reviews": [
    {
     "name": "سارا محمدی",
     "stars": 5,
     "text": "رنگ‌هاش زنده‌ست و روی دیوار خیلی قشنگ شد.",
     "sample": true
    },
    {
     "name": "رضا کریمی",
     "stars": 4,
     "text": "کیفیت چاپ و قابش از انتظارم بهتر بود.",
     "sample": true
    },
    {
     "name": "مریم احمدی",
     "stars": 5,
     "text": "دقیقاً همون چیزی بود که می‌خواستم.",
     "sample": true
    }
   ]
  },
  {
   "category": "clock",
   "description": "قطر ۶۰ سانتی‌متر",
   "id": "cl1",
   "name": "ساعت دیواری کلاسیک نمونه",
   "old_price": 2375000,
   "photo_url": "https://n11scdn.akamaized.net/a1/1000_1426/02/13/60/65/IMG-2359850469993274296.jpg",
   "photo_urls": [
    "https://n11scdn.akamaized.net/a1/1000_1426/02/13/60/65/IMG-2359850469993274296.jpg",
    "https://m.media-amazon.com/images/I/81OAedvLi3L.jpg",
    "https://ak1.ostkcdn.com/images/products/is/images/direct/a5f1c86b7ad064492f8ba3a2f6a249c86b216f61/Classic-Silent-Metal-Wall-Clocks-Decorative%2CBattery-Operated%2CBrown.jpg"
   ],
   "price_toman": 1900000,
   "stock": 10,
   "reviews": [
    {
     "name": "مریم احمدی",
     "stars": 5,
     "text": "بی‌صدا کار می‌کنه و ظاهرش خیلی شیکه.",
     "sample": true
    },
    {
     "name": "امیر حسینی",
     "stars": 5,
     "text": "عددها خوانا هستن و کیفیتش خوبه.",
     "sample": true
    }
   ]
  },
  {
   "category": "clock",
   "description": "موتور بی‌صدا",
   "id": "cl2",
   "name": "ساعت دیواری مدرن نمونه",
   "photo_url": "https://m.media-amazon.com/images/I/51QJauOFKHL._AC_SL3840_.jpg",
   "photo_urls": [
    "https://m.media-amazon.com/images/I/51QJauOFKHL._AC_SL3840_.jpg",
    "https://supplylegion.com/wp-content/uploads/2026/01/12-inch-round-wall-clock-silent-non-ticking-simple-wall-clock-operated-for-1.jpg",
    "https://i.etsystatic.com/20556035/r/il/503bcd/3880599962/il_1080xN.3880599962_bdcv.jpg"
   ],
   "price_toman": 2700000,
   "stock": 0,
   "reviews": [
    {
     "name": "زهرا رضایی",
     "stars": 5,
     "text": "بی‌صدا کار می‌کنه و ظاهرش خیلی شیکه.",
     "sample": true
    },
    {
     "name": "محمد صادقی",
     "stars": 4,
     "text": "عددها خوانا هستن و کیفیتش خوبه.",
     "sample": true
    },
    {
     "name": "فاطمه موسوی",
     "stars": 5,
     "text": "روی دیوار خیلی قشنگ دیده می‌شه.",
     "sample": true
    }
   ]
  },
  {
   "category": "statue",
   "description": "ارتفاع ۲۵ سانتی‌متر",
   "id": "st1",
   "name": "مجسمه دکوراتیو نمونه",
   "photo_url": "https://m.media-amazon.com/images/I/51hwvZCWOyL._AC_UF1000,1000_QL80_.jpg",
   "photo_urls": [
    "https://m.media-amazon.com/images/I/51hwvZCWOyL._AC_UF1000,1000_QL80_.jpg",
    "https://m.media-amazon.com/images/I/71qSoWeMPML.jpg",
    "https://www.sdlhome.com/media/product/428/image/2023/12/24/e42a8f1bcff0140faabef01a72469027.jpg"
   ],
   "price_toman": 950000,
   "stock": 6,
   "reviews": [
    {
     "name": "فاطمه موسوی",
     "stars": 5,
     "text": "جزئیاتش قشنگه و روی کنسول عالی شد.",
     "sample": true
    },
    {
     "name": "حسین نجفی",
     "stars": 4,
     "text": "کیفیت و وزن خوبی داره، راضی‌ام.",
     "sample": true
    }
   ]
  },
  {
   "category": "statue",
   "description": "رنگ برنزی",
   "id": "st2",
   "name": "مجسمه جفتی نمونه",
   "photo_url": "https://i.etsystatic.com/32557237/r/il/cf4956/6735938543/il_794xN.6735938543_r4hy.jpg",
   "photo_urls": [
    "https://i.etsystatic.com/32557237/r/il/cf4956/6735938543/il_794xN.6735938543_r4hy.jpg",
    "https://m.media-amazon.com/images/I/81Gnstt3kAL._AC_SL1500_.jpg",
    "https://bronzhaus.com/cdn/shop/products/W_YRD741-03.JPG-2022-4-2814.59.51.jpg?v=1652376287&width=740"
   ],
   "price_toman": 1450000,
   "stock": 15,
   "reviews": [
    {
     "name": "نگار کاظمی",
     "stars": 5,
     "text": "جزئیاتش قشنگه و روی کنسول عالی شد.",
     "sample": true
    },
    {
     "name": "علی مرادی",
     "stars": 5,
     "text": "کیفیت و وزن خوبی داره، راضی‌ام.",
     "sample": true
    },
    {
     "name": "سارا محمدی",
     "stars": 4,
     "text": "بسته‌بندی محکمی داشت و سالم رسید.",
     "sample": true
    }
   ]
  },
  {
   "category": "chandelier",
   "description": "۱۲ شاخه، سبک مدرن",
   "id": "ch3",
   "name": "لوستر اسپوتنیک طلایی نمونه",
   "photo_url": "https://m.media-amazon.com/images/I/61I9MzbP0HL.jpg",
   "photo_urls": [
    "https://m.media-amazon.com/images/I/61I9MzbP0HL.jpg",
    "https://m.media-amazon.com/images/I/71WSsOZM07L.jpg",
    "https://m.media-amazon.com/images/I/71DQ8JJgkrL.jpg"
   ],
   "price_toman": 15900000,
   "stock": 3,
   "reviews": [
    {
     "name": "سارا محمدی",
     "stars": 5,
     "text": "نورش خیلی گرم و قشنگه، پذیرایی رو کامل عوض کرد.",
     "sample": true
    },
    {
     "name": "رضا کریمی",
     "stars": 4,
     "text": "کیفیت ساختش خوبه و نصبش هم راحت بود.",
     "sample": true
    }
   ]
  },
  {
   "category": "chandelier",
   "description": "بدنه چوب و فلز مشکی",
   "id": "ch4",
   "name": "لوستر روستیک چوبی نمونه",
   "photo_url": "https://m.media-amazon.com/images/I/71Gk7nZdSqL.jpg",
   "photo_urls": [
    "https://m.media-amazon.com/images/I/71Gk7nZdSqL.jpg",
    "https://www.ezerliving.com/media/product/257/image/2026/04/10/c49735be2ec0b4f7a5ab40f26b2b503e.jpg",
    "https://i.pinimg.com/originals/0d/90/71/0d90719a35dd034fb32b0e909b3b1207.jpg"
   ],
   "price_toman": 9800000,
   "stock": 7,
   "reviews": [
    {
     "name": "مریم احمدی",
     "stars": 5,
     "text": "نورش خیلی گرم و قشنگه، پذیرایی رو کامل عوض کرد.",
     "sample": true
    },
    {
     "name": "امیر حسینی",
     "stars": 4,
     "text": "کیفیت ساختش خوبه و نصبش هم راحت بود.",
     "sample": true
    },
    {
     "name": "زهرا رضایی",
     "stars": 5,
     "text": "دقیقاً مثل عکس بود، از خریدم راضی‌ام.",
     "sample": true
    }
   ]
  },
  {
   "category": "lamp",
   "description": "پایه سرامیک لعاب‌دار",
   "id": "la3",
   "name": "آباژور سرامیکی نمونه",
   "photo_url": "https://cdn.zhufanyun.com/ai-website-builder/temp/shops/shop_lJlr7B6C1bpxyeJD1mIvcQuF/creative-studio/hBoJuiQD1NiCGhSaZ_G_QlS3.png",
   "photo_urls": [
    "https://cdn.zhufanyun.com/ai-website-builder/temp/shops/shop_lJlr7B6C1bpxyeJD1mIvcQuF/creative-studio/hBoJuiQD1NiCGhSaZ_G_QlS3.png",
    "https://lightingnewyork.com/on/demandware.static/-/Sites-master-catalog-lny/default/dwea9c957c/brand/wwd/productimages/61318-2.jpg",
    "https://assets.wfcdn.com/im/71937166/compr-r85/1236/123644365/Brushstroke+Table+Lamp.jpg"
   ],
   "price_toman": 1750000,
   "stock": 0,
   "reviews": [
    {
     "name": "زهرا رضایی",
     "stars": 5,
     "text": "نور ملایمی داره و برای کنار تخت عالیه.",
     "sample": true
    },
    {
     "name": "محمد صادقی",
     "stars": 5,
     "text": "ظاهرش شیک و جنسش باکیفیته.",
     "sample": true
    }
   ]
  },
  {
   "category": "lamp",
   "description": "بازوی خمیده، پایه مرمری",
   "id": "la4",
   "name": "آباژور قوسی ایستاده نمونه",
   "photo_url": "https://ce1999-mudo.akinoncloudcdn.com/products/2026/03/09/610549/78217d04-bace-4049-ab5b-8aca0333c1ef.jpg",
   "photo_urls": [
    "https://ce1999-mudo.akinoncloudcdn.com/products/2026/03/09/610549/78217d04-bace-4049-ab5b-8aca0333c1ef.jpg",
    "https://i.pinimg.com/originals/b1/20/05/b12005f2332119d3f1b652b0ce75bb53.jpg",
    "https://myer-media.com.au/wcsstore/MyerCatalogAssetStore/images/50/512/4372/4/1/231902200/231902200_1_720x928.jpg"
   ],
   "price_toman": 6900000,
   "stock": 9,
   "reviews": [
    {
     "name": "فاطمه موسوی",
     "stars": 5,
     "text": "نور ملایمی داره و برای کنار تخت عالیه.",
     "sample": true
    },
    {
     "name": "حسین نجفی",
     "stars": 4,
     "text": "ظاهرش شیک و جنسش باکیفیته.",
     "sample": true
    },
    {
     "name": "نگار کاظمی",
     "stars": 5,
     "text": "بسته‌بندی خوبی داشت و سالم رسید.",
     "sample": true
    }
   ]
  },
  {
   "category": "painting",
   "description": "بوم رنگ روغن، بدون قاب",
   "id": "pa3",
   "name": "تابلوی انتزاعی نمونه",
   "photo_url": "https://i5.walmartimages.com/asr/902b6035-3f1e-4dda-94e2-d1ab29ee958f.159dde1ed4344acf81c6a69a26b40e94.jpeg",
   "photo_urls": [
    "https://i5.walmartimages.com/asr/902b6035-3f1e-4dda-94e2-d1ab29ee958f.159dde1ed4344acf81c6a69a26b40e94.jpeg",
    "https://i5.walmartimages.com/asr/c22d7779-921f-47a8-8933-d1fbd1ba87e1_1.cdda11cdd264c7a5bce94f59ee64c05a.jpeg",
    "https://decorlandsv.com/wp-content/uploads/2021/10/Super-Color.jpg"
   ],
   "price_toman": 4200000,
   "stock": 2,
   "reviews": [
    {
     "name": "نگار کاظمی",
     "stars": 5,
     "text": "رنگ‌هاش زنده‌ست و روی دیوار خیلی قشنگ شد.",
     "sample": true
    },
    {
     "name": "علی مرادی",
     "stars": 4,
     "text": "کیفیت چاپ و قابش از انتظارم بهتر بود.",
     "sample": true
    }
   ]
  },
  {
   "category": "painting",
   "description": "قاب چوبی، ابعاد ۷۰×۱۰۰",
   "id": "pa4",
   "name": "تابلوی منظره نمونه",
   "photo_url": "https://ak1.ostkcdn.com/images/products/is/images/direct/224c218dff838ef8d323f521472b976d35104284/Ethan-Harper-Premium-Framed-Canvas--Ready-to-Hang.jpg",
   "photo_urls": [
    "https://ak1.ostkcdn.com/images/products/is/images/direct/224c218dff838ef8d323f521472b976d35104284/Ethan-Harper-Premium-Framed-Canvas--Ready-to-Hang.jpg",
    "https://jnk.bp-cdn.net/images/product/cvtop3367_2574550.jpeg",
    "https://www.worldmarket.com/on/demandware.static/-/Sites-wm-master-catalog/default/dwfbe24de2/images/large/121180_XXX_v1.jpg"
   ],
   "price_toman": 3800000,
   "stock": 11,
   "reviews": [
    {
     "name": "سارا محمدی",
     "stars": 5,
     "text": "رنگ‌هاش زنده‌ست و روی دیوار خیلی قشنگ شد.",
     "sample": true
    },
    {
     "name": "رضا کریمی",
     "stars": 5,
     "text": "کیفیت چاپ و قابش از انتظارم بهتر بود.",
     "sample": true
    },
    {
     "name": "مریم احمدی",
     "stars": 4,
     "text": "دقیقاً همون چیزی بود که می‌خواستم.",
     "sample": true
    }
   ]
  },
  {
   "category": "clock",
   "description": "چوب گردو، قطر ۴۰ سانتی‌متر",
   "id": "cl3",
   "name": "ساعت دیواری چوبی نمونه",
   "photo_url": "https://acdn-us.mitiendanube.com/stores/003/195/196/products/30-28a4960015392a921c17629931042889-1024-1024.png",
   "photo_urls": [
    "https://acdn-us.mitiendanube.com/stores/003/195/196/products/30-28a4960015392a921c17629931042889-1024-1024.png",
    "https://i.etsystatic.com/65327224/r/il/df6fa0/7923360006/il_800x800.7923360006_b1d4.jpg",
    "https://i.etsystatic.com/65327224/r/il/a223b9/8013271249/il_1588xN.8013271249_f9f1.jpg"
   ],
   "price_toman": 1450000,
   "stock": 5,
   "reviews": [
    {
     "name": "مریم احمدی",
     "stars": 5,
     "text": "بی‌صدا کار می‌کنه و ظاهرش خیلی شیکه.",
     "sample": true
    },
    {
     "name": "امیر حسینی",
     "stars": 4,
     "text": "عددها خوانا هستن و کیفیتش خوبه.",
     "sample": true
    }
   ]
  },
  {
   "category": "clock",
   "description": "قاب فلزی طلایی، قطر ۵۰ سانتی‌متر",
   "id": "cl4",
   "name": "ساعت دیواری طلایی نمونه",
   "photo_url": "https://ae01.alicdn.com/kf/HTB1atasPNTpK1RjSZR0q6zEwXXa7/2019-Large-Wall-Clock-Decorative-Hanging-Watch-For-Home-Office-Brief-Wall-Digital-Clock-Simple-Watch.jpg",
   "photo_urls": [
    "https://ae01.alicdn.com/kf/HTB1atasPNTpK1RjSZR0q6zEwXXa7/2019-Large-Wall-Clock-Decorative-Hanging-Watch-For-Home-Office-Brief-Wall-Digital-Clock-Simple-Watch.jpg",
    "https://asset1.ruecdn.com/images/product/305022/3050228188_RLLDTH_1.jpg",
    "https://www.robertdyas.co.uk/media/catalog/product/3/7/379185_1.jpg"
   ],
   "price_toman": 2300000,
   "stock": 3,
   "reviews": [
    {
     "name": "زهرا رضایی",
     "stars": 5,
     "text": "بی‌صدا کار می‌کنه و ظاهرش خیلی شیکه.",
     "sample": true
    },
    {
     "name": "محمد صادقی",
     "stars": 4,
     "text": "عددها خوانا هستن و کیفیتش خوبه.",
     "sample": true
    },
    {
     "name": "فاطمه موسوی",
     "stars": 5,
     "text": "روی دیوار خیلی قشنگ دیده می‌شه.",
     "sample": true
    }
   ]
  },
  {
   "category": "statue",
   "description": "ارتفاع ۲۰ سانتی‌متر",
   "id": "st3",
   "name": "مجسمه فیل نمونه",
   "photo_url": "https://www.ikorii.com/cdn/shop/products/S679fac8e87944c61bf7d7b38c8adbef4f_1_2000x.jpg?v=1657511854",
   "photo_urls": [
    "https://www.ikorii.com/cdn/shop/products/S679fac8e87944c61bf7d7b38c8adbef4f_1_2000x.jpg?v=1657511854",
    "https://www.nilkamalhomes.com/cdn/shop/files/NKL_4460.jpg?v=1697524131&width=1214",
    "https://homevalley.co.uk/cdn/shop/files/set-of-2-elephant-figurine-statues-ornaments-homevalley-co-uk-9.jpg?v=1735578231&width=1445"
   ],
   "price_toman": 780000,
   "stock": 14,
   "reviews": [
    {
     "name": "فاطمه موسوی",
     "stars": 5,
     "text": "جزئیاتش قشنگه و روی کنسول عالی شد.",
     "sample": true
    },
    {
     "name": "حسین نجفی",
     "stars": 5,
     "text": "کیفیت و وزن خوبی داره، راضی‌ام.",
     "sample": true
    }
   ]
  },
  {
   "category": "statue",
   "description": "ارتفاع ۳۰ سانتی‌متر، رنگ سفید",
   "id": "st4",
   "name": "مجسمه فرشته نمونه",
   "photo_url": "https://cdn.shopify.com/s/files/1/0506/4481/1932/products/Angel-Statue-Home-Decor-Ornaments-Living-Room-Crafts-Sculpture-Room-Decoration-Desktop-Accessories_97faa2a4-0cd8-4e98-98c3-bc4e987cf035.jpg?v=1649149051",
   "photo_urls": [
    "https://cdn.shopify.com/s/files/1/0506/4481/1932/products/Angel-Statue-Home-Decor-Ornaments-Living-Room-Crafts-Sculpture-Room-Decoration-Desktop-Accessories_97faa2a4-0cd8-4e98-98c3-bc4e987cf035.jpg?v=1649149051",
    "https://i.etsystatic.com/64694007/r/il/341619/8043580561/il_fullxfull.8043580561_c2gy.jpg",
    "https://m.media-amazon.com/images/I/61IGb9Odm1L._AC_.jpg"
   ],
   "price_toman": 1150000,
   "stock": 0,
   "reviews": [
    {
     "name": "نگار کاظمی",
     "stars": 5,
     "text": "جزئیاتش قشنگه و روی کنسول عالی شد.",
     "sample": true
    },
    {
     "name": "علی مرادی",
     "stars": 4,
     "text": "کیفیت و وزن خوبی داره، راضی‌ام.",
     "sample": true
    },
    {
     "name": "سارا محمدی",
     "stars": 5,
     "text": "بسته‌بندی محکمی داشت و سالم رسید.",
     "sample": true
    }
   ]
  }
 ],
 "shop_name": "عالی‌جناب دکور"
};

export const SEED_ANNOUNCEMENT = {"text": "سلام به مناسبت شب یلدا روی آباژور و ساعت ۲۰درصد تخفیف داریم", "active": true};
