# Image credits

## Art direction — concept "Than & Đá" (charcoal & stone)

Every menu photo follows one concept. Rules are measurable so a new photo can be checked against them:

1. **Backdrop**: slate, charcoal-black, dark stoneware or burnt wood. After grading the frame's mean luminance is ~0.36 (0 = black, 1 = white) and the corners are ~35% darker than the centre (vignette). The dish is the brightest thing in the frame.
2. **Light**: one warm, directional light, soft shadows; steam or smoke where the dish has it. No on-camera flash look.
3. **Vessels**: cast-iron pan, stone/clay pot (ttukbaegi), dark glazed ceramic, brass bowl, glass. No plastic, paper, gingham cloth, bright budget stainless trays, packaging.
4. **Angle by group**: grilled/raw meat, sides, desserts → top-down or near top-down; hotpots → ~45° or top-down on the pot; drinks → eye level on a dark backdrop; combos → whole table from above.
5. **Framing**: 4:3, dish centred, dish fills 60–80% of the frame (crop zoom set per photo in `scripts/fetch_images.py`). Products 1200×900 ≤ 180 KB, hero 2400×1600 ≤ 350 KB.
6. **One grade for all** (`grade()` in `scripts/fetch_images.py`): exposure normalised to the same mean (gamma, limited 0.85–1.7), light (20%) grey-world colour balance then one warm white point (R ×1.05, B ×0.92), mild S-curve, greens −15% saturation and other hues +5%, vignette 0.38, light unsharp mask. Food colours are not repainted.
7. **Never**: people's faces, hands in the main subject, readable text, logos, labels, watermarks; no AI-generated images.

Reality check: free photo libraries rarely have Korean restaurant dishes shot in this exact style, so some items are the closest *correct* dish rather than a perfect studio shot — see "Known gaps" below. Shooting the restaurant's own dishes on one slate board with the rules above is the way to close them.

## Licence and process

- [Pexels](https://www.pexels.com/license/): free for commercial use, no attribution required; credits listed anyway.
- [Wikimedia Commons](https://commons.wikimedia.org/) and the [WordPress Photo Directory](https://wordpress.org/photos/), found through the Commons and Openverse APIs. Only **CC0 / public domain / CC BY** files are used (CC BY-SA, NC and ND excluded). **CC BY files require attribution**: author, link and licence are in the table and on the site's `/credits` page (built from this file) — keep both. Changes made to every file: resized, cropped to 4:3, colour-graded.
- Unsplash (bot check) and Pixabay (API key) were not used.

Files are taken from the Pexels CDN at 2400 px (hero 2600 px) or as the 1920 px Commons thumbnail, then cropped, graded and saved as progressive JPEG by `scripts/fetch_images.py`. Re-run with `python scripts/fetch_images.py [slug ...|hero]` (needs Pillow, numpy, curl); `IMG_OUT=/some/dir` stages the output elsewhere for review. Pexels photographer names were not individually re-verified ("see page" = open the Pexels URL for the credit).

| Item | File | Source | Photographer | Licence / match |
|---|---|---|---|---|
| hero (homepage banner) | `public/images/hero.jpg` | https://www.pexels.com/photo/18426526/ | see page | Pexels · exact |
| lau-bo | `public/images/products/lau-bo.jpg` | https://commons.wikimedia.org/wiki/File:Tajima_Beef_Shabu-Shabu_Hot_Pot_(25519259666).jpg | Nishimuraya Kinosaki Onsen | **CC BY 2.0** https://creativecommons.org/licenses/by/2.0/ — resized, cropped, colour-graded · exact (thin beef dipped in clear broth, hotpot, dark backdrop) (r3) |
| lau-hai-san | `public/images/products/lau-hai-san.jpg` | https://commons.wikimedia.org/wiki/File:Haemul-jeongol.jpg | hide pose | **CC0 1.0** · exact |
| lau-nam | `public/images/products/lau-nam.jpg` | https://www.pexels.com/photo/8954065/ | see page | Pexels · **approximate** (vegetable & tofu pot) |
| lau-cay | `public/images/products/lau-cay.jpg` | https://commons.wikimedia.org/wiki/File:Chongqing_hotpot.1.jpg | Hawyih | **Public domain** · exact (Chongqing/Sichuan mala broth) |
| lau-kim-chi | `public/images/products/lau-kim-chi.jpg` | https://commons.wikimedia.org/wiki/File:Kimchi_jjigae_-_San_Francisco,_CA.jpg | Daderot | **CC0** · exact |
| lau-tom-yum | `public/images/products/lau-tom-yum.jpg` | https://www.pexels.com/photo/10398943/ | see page | Pexels · exact |
| ba-chi-bo-my | `public/images/products/ba-chi-bo-my.jpg` | https://commons.wikimedia.org/wiki/File:Sliced_Matsusaka_wagyu_beef.jpg | Schellack | **CC BY 3.0** https://creativecommons.org/licenses/by/3.0/ — resized, cropped, colour-graded · exact |
| bo-bulgogi | `public/images/products/bo-bulgogi.jpg` | https://commons.wikimedia.org/wiki/File:Bulgogi_in_Seoul.jpg | Brücke-Osteuropa | **CC0** · exact |
| ba-chi-heo | `public/images/products/ba-chi-heo.jpg` | https://commons.wikimedia.org/wiki/File:Samgyeopsal_(pork_belly).jpg | idkjm123 | **CC0 1.0** · exact |
| suon-bo | `public/images/products/suon-bo.jpg` | https://commons.wikimedia.org/wiki/File:Korean_BBQ-LA_Galbi-01.jpg | SauceSupreme | **CC BY 2.0** https://creativecommons.org/licenses/by/2.0/ — resized, cropped, colour-graded · exact (LA galbi) |
| nam-bo | `public/images/products/nam-bo.jpg` | https://www.pexels.com/photo/20036092/ | Jed ji | Pexels · **approximate** (thin marbled raw beef slices) |
| dui-ga | `public/images/products/dui-ga.jpg` | https://wordpress.org/photos/photo/1636a16e72/ | Vishnu Chandra | **CC0 1.0** · exact (boneless grilled chicken thighs) |
| tom-nuong | `public/images/products/tom-nuong.jpg` | https://www.pexels.com/photo/1998920/ | Kristina Paukshtite | Pexels · exact |
| muc-nuong | `public/images/products/muc-nuong.jpg` | https://commons.wikimedia.org/wiki/File:Tong-ojingeo-gui.jpg | happy11u | **CC0** · exact |
| bach-tuoc | `public/images/products/bach-tuoc.jpg` | https://www.pexels.com/photo/14885388/ | see page | Pexels · exact |
| kimchi | `public/images/products/kimchi.jpg` | https://commons.wikimedia.org/wiki/File:Baechu-gimchi_and_kkaldugi.jpg | chomjong | **CC BY 2.0** https://creativecommons.org/licenses/by/2.0/ — resized, cropped, colour-graded · exact (brass bowl) |
| khoai-tay-chien | `public/images/products/khoai-tay-chien.jpg` | https://www.pexels.com/photo/1583884/ | see page | Pexels · exact |
| com-chien-kim-chi | `public/images/products/com-chien-kim-chi.jpg` | https://commons.wikimedia.org/wiki/File:Kimchi_fried_rice.jpg | Sharon Ang | **CC0** · exact (with fried egg) |
| com-nam | `public/images/products/com-nam.jpg` | https://commons.wikimedia.org/wiki/File:Jumeok-bap_1.jpg | CCkorea Seoul | **CC BY 2.0** https://creativecommons.org/licenses/by/2.0/ — resized, cropped, colour-graded · exact (Korean jumeok-bap with perilla leaves, no white plate) (r3) |
| salad | `public/images/products/salad.jpg` | https://www.pexels.com/photo/6428245/ | see page | Pexels · **approximate** (green salad, dark marble) |
| bap-pho-mai | `public/images/products/bap-pho-mai.jpg` | https://commons.wikimedia.org/wiki/File:Corn_cheese_2.jpg | lazy fri13th | **CC BY 2.0** https://creativecommons.org/licenses/by/2.0/ — resized, cropped, colour-graded · exact (cast-iron skillet) |
| trung-hap | `public/images/products/trung-hap.jpg` | https://commons.wikimedia.org/wiki/File:Korean.cuisine-Gyeran.jjim-01.jpg | LWY | **CC BY 2.0** https://creativecommons.org/licenses/by/2.0/ — resized, cropped, colour-graded · exact (stone pot) |
| rau-nam | `public/images/products/rau-nam.jpg` | https://commons.wikimedia.org/wiki/File:Ingredients_for_Japanese_Hot_Pot_(4105049775).jpg | Geoff Peters | **CC BY 2.0** https://creativecommons.org/licenses/by/2.0/ — resized, cropped, colour-graded · exact (hotpot platter: enoki, shiitake, button mushroom, greens, fried tofu) (r3) |
| coca | `public/images/products/coca.jpg` | https://www.pexels.com/photo/8879617/ | Ron Lach | Pexels · exact (unbranded glass) |
| sprite | `public/images/products/sprite.jpg` | https://www.pexels.com/photo/5668200/ | see page | Pexels · exact (glass of lemon-lime soda with ice and lime, no brand; mint garnish) (r3) |
| nuoc-cam | `public/images/products/nuoc-cam.jpg` | https://www.pexels.com/photo/8228297/ | see page | Pexels · exact |
| tra-dao | `public/images/products/tra-dao.jpg` | https://www.pexels.com/photo/1484678/ | see page | Pexels · **approximate** (iced tea with a side of peach pieces) |
| tra-hoa-cuc | `public/images/products/tra-hoa-cuc.jpg` | https://www.pexels.com/photo/8330323/ | see page | Pexels · **approximate** (flower tea, glass teapot) |
| bia-tiger | `public/images/products/bia-tiger.jpg` | https://www.pexels.com/photo/6223373/ | see page | Pexels · exact (unbranded mug) |
| bia-heineken | `public/images/products/bia-heineken.jpg` | https://www.pexels.com/photo/19106394/ | Andrew Patrick | Pexels · exact (unbranded glass) |
| kem-dua | `public/images/products/kem-dua.jpg` | https://www.pexels.com/photo/28735376/ | Kunal Lakhotia (from search listing, not verified on page) | Pexels · exact (coconut ice cream served in the coconut shell) (r3) |
| banh-flan | `public/images/products/banh-flan.jpg` | https://www.pexels.com/photo/14064616/ | Max Griss | Pexels · exact |
| combo-cap-doi | `public/images/products/combo-cap-doi.jpg` | https://commons.wikimedia.org/wiki/File:Korean.cuisine-Samgyeopsal-01.jpg | hellochris | **CC BY 2.0** https://creativecommons.org/licenses/by/2.0/ — resized, cropped, colour-graded · exact (samgyeopsal on the dome grill) |
| combo-ban-be | `public/images/products/combo-ban-be.jpg` | https://www.pexels.com/photo/20036084/ | see page | Pexels · exact (Korean BBQ spread) |
| combo-gia-dinh | `public/images/products/combo-gia-dinh.jpg` | https://commons.wikimedia.org/wiki/File:Samgyeopsal_table.jpg | 이동원 | **CC0 1.0** · exact |
| combo-chay | `public/images/products/combo-chay.jpg` | https://commons.wikimedia.org/wiki/File:Vegetarian_hot_pot_of_The_Veggie_House_-_panoramio.jpg | susan curry | **CC BY 3.0** https://creativecommons.org/licenses/by/3.0/ — resized, cropped, colour-graded · exact (vegetarian hotpot: tofu skin, broccoli, corn, cabbage, dark pot, top-down) (r3) |
| combo-bbq-party | `public/images/products/combo-bbq-party.jpg` | https://www.pexels.com/photo/8980224/ | see page | Pexels · exact (meat on the grill) |

## Known gaps against the concept
- No free photo matched both "correct dish" and "dark slate restaurant shot" for: `lau-nam`, `nam-bo`, `tra-dao`, `tra-hoa-cuc`, `salad` — closest correct photos are used.
- Round 3 (fix of six): `lau-bo`, `sprite`, `rau-nam`, `kem-dua`, `combo-chay`, `com-nam` now show the correct dish. `kem-dua` keeps a light green backdrop and `sprite` a dark-grey stone with mint/orange garnish — correct dish was preferred over tone.
- Light tableware remains in `combo-ban-be` (light wood); the shared grade pulls it down but cannot make it slate.
- Recommended: photograph the restaurant's own dishes on one slate board, warm side light, 4:3, and replace through Admin → Thực đơn.
