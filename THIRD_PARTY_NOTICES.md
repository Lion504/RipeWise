# Third-party notices

RipeWise is a non-commercial university project. It uses the models, software, data and fonts below under their own licences. The RipeWise add-on model is licensed **CC BY-NC 4.0: non-commercial use only.** The RipeWise source code itself is under the MIT licence (see the `LICENSE` file); that licence does not cover the model or the datasets.

Facts below were checked against the publisher pages on 27 November 2026, except the datasets added for the fruit-naming add-on in model versions 1.0.1 and 1.1.0, which are taken from the model card (5 December 2026). Where two sources disagree, the stricter licence is applied.

## Models

### RipeWise ripeness add-ons (fine-tuned model)
- Four LoRA add-ons (GGUF) for Qwen3.5-0.8B, by timo6677 (Hugging Face) / Lion504 (GitHub). Release `aca54ebe8b75a2209fb956e097c9e76d5794ff43` (model version 1.1.0).
- Licence: **Creative Commons Attribution-NonCommercial 4.0 (CC BY-NC 4.0)**, https://creativecommons.org/licenses/by-nc/4.0/legalcode
- Source: https://huggingface.co/timo6677/qwen3.5-0.8b-fruit-ripeness-lora
- Non-commercial use only. Not for food-safety decisions, spoilage detection or commercial grading.
- The non-commercial licence follows the Multi-Stage Apple Dataset article (see Datasets).

### Qwen3.5-0.8B (base model)
- Copyright the Qwen team, Alibaba Cloud. https://huggingface.co/Qwen/Qwen3.5-0.8B
- Licence: **Apache License 2.0**, https://www.apache.org/licenses/LICENSE-2.0 (declared in the model card metadata; the repository contains a LICENSE file).
- NOTICE: the Qwen3.5-0.8B repository contains no NOTICE file, so no NOTICE text has to be reproduced (Apache 2.0 section 4(d)). The unsloth GGUF vision-projector repository (`unsloth/Qwen3.5-0.8B-GGUF`) is also declared Apache 2.0.
- Changes (Apache 2.0 section 4(b)): the files used by RipeWise were converted to GGUF with llama.cpp and quantised to Q4_K_M; the vision projector (`mmproj-BF16.gguf`) is from unsloth/Qwen3.5-0.8B-GGUF, unchanged. The ripeness add-ons are a separate work under CC BY-NC 4.0.

## Software

### llama.cpp
- Copyright (c) 2023-2026 The ggml authors. Licence: **MIT**. https://github.com/ggml-org/llama.cpp/blob/master/LICENSE

### llama.rn
- Copyright (c) 2023 Jhen-Jie Hong. Licence: **MIT**. https://github.com/mybigday/llama.rn/blob/main/LICENSE
- React Native binding that runs llama.cpp inside the app.

Other npm and Python dependencies carry their own licences, which come with their packages (see `mobile/bun.lock` and `backend/uv.lock`).

## Datasets (used to train the add-ons; no images are redistributed)

| Dataset | Authors | Licence | Source |
|---|---|---|---|
| BananaImageBD v2 | Ferdaus, M. H., Prito, R. H., Rasel, A. A. S., Ahmed, M., Saykot, M. J. H., Shanta, S. S., Akter, S., Das, A. C., Islam, M. M., Hasan, M., Ali, S. (2024). Mendeley Data. | CC BY 4.0 | https://doi.org/10.17632/ptfscwtnyz.2 |
| BananaID v1 | Mutrofin, S., Fatichah, C., Yuniarti, A., Setiawan, E. (2025). Mendeley Data. | CC BY 4.0 (as stated on the model card; not re-checked at the source) | https://doi.org/10.17632/h6n5srjjyw.1 |
| Banana Prata Catarina v1 | Martins Neto, J. L. (2023). Mendeley Data. | CC BY 4.0 (as stated on the model card; not re-checked at the source) | https://doi.org/10.17632/7vb4djkbrc.1 |
| A Multi-Stage, Pixel-Level Annotated Apple Dataset for Precision Agriculture Research, v4 | Wang, D., Wang, B. (2026). Mendeley Data. | Record page: CC BY 4.0. Data in Brief article (PMC13226782): CC BY-NC 4.0. **Stricter one applied: non-commercial.** | https://doi.org/10.17632/gfcmdbvw65.4 |
| OpenField-BD Tomato Maturity Detection Dataset | Rahim, U. F., Rahman, M. M. (2026). Zenodo. | CC BY 4.0 | https://doi.org/10.5281/zenodo.20176021 |
| Unified Tomato Detection and Ripeness Dataset | Karkooti, P. (2026). Hugging Face. | CC BY 4.0 | https://huggingface.co/datasets/ParsaVictor/tomato-ripeness-detection |
| COCO 2017 (non-fruit photos for fruit naming) | Lin, T.-Y., et al. (2014). Microsoft COCO: Common Objects in Context. | Annotations CC BY 4.0; each photo keeps its own licence (CC BY 2.0, CC BY-SA 2.0, CC BY-NC 2.0 or CC BY-NC-SA 2.0). As stated on the model card. | https://cocodataset.org |
| Open Images V7 (non-fruit photos for fruit naming) | Kuznetsova, A., et al. (2020). The Open Images Dataset V4. | Only photos under CC BY 2.0 were used; annotations CC BY 4.0. As stated on the model card. | https://storage.googleapis.com/openimages/web/index.html |
| Fruits-360, 100x100 version (non-fruit and studio fruit photos for fruit naming) | Muresan, H., Oltean, M. (2018). | CC BY-SA 4.0 (as stated on the model card) | https://github.com/fruits-360/fruits-360-100x100 |
| Packeat, training split (fruit naming, model 1.1.0) | Nesteruk, S., Illarionova, S., Elina, T., Bezzateev, S., Burnaev, E. (2025). Zenodo 16901178. | CC BY 4.0 (as stated on the model card) | https://doi.org/10.5281/zenodo.16901178 |
| FruitNet v3, lime, orange, guava and pomegranate (fruit naming, model 1.1.0) | Meshram, V. (2022). Mendeley Data b6fftwbr2v. | CC BY 4.0 (as stated on the model card) | https://doi.org/10.17632/b6fftwbr2v.3 |
| iNaturalist research-grade photos (fruit naming, model 1.1.0) | iNaturalist observers. | Each photo's own licence: 867 CC BY-NC, 107 CC BY, 28 CC0, 15 CC BY-SA (as stated on the model card). The per-photo attribution list is in the training repository (`attribution/`). | https://github.com/Lion504/fruit-ripeness-vlm |

BananaImageBD article: Data in Brief, https://doi.org/10.1016/j.dib.2024.111239. The Unified Tomato dataset merges Tomato Defects (Universitas Hasanuddin), tomato-sxsc7 (Dai Tran Van), tomato_count_project (canberk), tomato-v1 (papapeto), tomato-detection-sorting and tomato-classification.

The fruit-naming add-on was trained with 1,679 ShareAlike photos (Fruits-360, COCO and iNaturalist). No photo is included in the add-on file. Whether a trained add-on counts as an adaptation of its training photos is not settled; the model card discusses this. The add-on stays CC BY-NC 4.0.

CC BY 4.0 text: https://creativecommons.org/licenses/by/4.0/legalcode

## Font

### Plus Jakarta Sans
- Copyright 2020 The Plus Jakarta Sans Project Authors (https://github.com/tokotype/PlusJakartaSans). No Reserved Font Name.
- Licence: **SIL Open Font License 1.1**, https://openfontlicense.org/ (full text below). Bundled through the npm package `@expo-google-fonts/plus-jakarta-sans`.

## Guide and nutrition data

- Ripeness guides cite United States Department of Agriculture publications (AMS grade standards and visual aids, FNS and ARS pages). The sources are listed in each guide inside the app. Works of the US federal government are in the public domain (17 U.S.C. 105). This could not be re-checked on usda.gov (the site refused the request), so it rests on the statute.
- Nutrition values (per 100 g) are cached from the Fruityvice web service, https://www.fruityvice.com. The site calls it free to use but states no licence or attribution terms.

## Recipe photos

The photos are bundled in the app, resized and cropped to 3:2. "similar dish" marks a stand-in for the exact recipe.

| Recipe | Photo by | Licence | Source |
|---|---|---|---|
| Green banana curry | Duhita Ragini Kalita | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Source](https://commons.wikimedia.org/wiki/File:Raw_Banana_and_Potato_Curry.jpg) |
| Boiled green bananas | Cynthia Doresi | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Source](https://commons.wikimedia.org/wiki/File:Boiled_bananas_garnished_with_spring_onions_served_for_breakfast.jpg) |
| Banana stir-fry with peanuts (similar dish) | Shobha Elizabeth John | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Source](https://commons.wikimedia.org/wiki/File:Banana_fry.JPG) |
| Banana and oat breakfast bowl | Ella Olsson | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Source](https://commons.wikimedia.org/wiki/File:Banana_Oatmeal_Breakfast_Bowl_(44302857265).jpg) |
| Frozen banana bites | Vegan Feast Catering | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Source](https://commons.wikimedia.org/wiki/File:Frozen_Banana_(4851833785).jpg) |
| Classic banana bread | Shisma | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) | [Source](https://commons.wikimedia.org/wiki/File:Banana_bread_slices.jpg) |
| Two-ingredient banana pancakes | Heliodex | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | [Source](https://commons.wikimedia.org/wiki/File:Pancakes_(Vegan)_-_Banana_(Cropped).jpg) |
| Banana smoothie | Maryjeanne.li | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Source](https://commons.wikimedia.org/wiki/File:Banana_smoothie_with_weetbix.jpeg) |
| Green apple jelly (similar dish) | Nutrition, Food Safety & Health | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | [Source](https://commons.wikimedia.org/wiki/File:Stacked_crab_apple_jelly_on_deck.jpg) |
| Sour apple chutney | GoDakshin | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) | [Source](https://commons.wikimedia.org/wiki/File:Apple_Pachadi_Gojju_Chutney_(3117296225).jpg) |
| Apple pie | Shisma | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) | [Source](https://commons.wikimedia.org/wiki/File:Apple_pie_24.jpg) |
| Baked apples | Brücke-Osteuropa | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) | [Source](https://commons.wikimedia.org/wiki/File:Brat%C3%A4pfel_1.JPG) |
| Apple, celery and walnut salad | KaMan | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Source](https://commons.wikimedia.org/wiki/File:Waldorf_Salad_(Aunt_Caroline%27s_recipe).jpg) |
| Homemade applesauce | Taken | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | [Source](https://commons.wikimedia.org/wiki/File:Apple-sauce-544676.jpg) |
| Apple crumble (similar dish) | Acabashi | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Source](https://commons.wikimedia.org/wiki/File:Blackberry_and_apple_crumble_at_Black_Horse_Inn,_Nuthurst_West_Sussex_England_1.jpg) |
| Apple muffins | Katrin Gilger | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0) | [Source](https://commons.wikimedia.org/wiki/File:Apple_Streusel_Muffins_(4671683666).jpg) |
| Fried green tomatoes | ninjapoodles | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Source](https://commons.wikimedia.org/wiki/File:Fried_green_tomatoes.jpg) |
| Quick pickled green tomatoes | Georgian Recipes at Georgia About | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) | [Source](https://commons.wikimedia.org/wiki/File:Marinated_green_tomatoes.jpg) |
| Roasted tomato and pepper salad (similar dish) | Ryan Snyder | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | [Source](https://commons.wikimedia.org/wiki/File:Roasted_Bell_Peppers_(3138711870).jpg) |
| Tomato and basil salad | Kolforn | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Source](https://commons.wikimedia.org/wiki/File:-2017-03-08_Tomato,_basil_and_onion_salad,_Trimingham.JPG) |
| Tomato bruschetta | Missvain | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) | [Source](https://commons.wikimedia.org/wiki/File:Bruschetta_at_The_Bar_at_MacArthur_Place_-_Sarah_Stierch.jpg) |
| Simple tomato sauce | Dennis Klein klein2 | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | [Source](https://commons.wikimedia.org/wiki/File:Fresh_Tomato_Sauce_(Unsplash).jpg) |
| Tomato soup | E4024 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) | [Source](https://commons.wikimedia.org/wiki/File:Tomato_soup,_Turkish_style.jpg) |
| Apple slices with peanut butter dip | Aasiya Khan | [Unsplash License](https://unsplash.com/license) | [Source](https://unsplash.com/photos/F-ReDCrjQbo) |
| Green tomato chutney (similar dish) | Bonnie Hawkins | [Unsplash License](https://unsplash.com/license) | [Source](https://unsplash.com/photos/TqWQIOCQ5No) |

## Illustration

- `mobile/assets/banana-editorial.png` is an illustration made for this project. It is not copied from a third-party work.

## Licence texts

Recipe photo licences: CC BY-SA 2.0 https://creativecommons.org/licenses/by-sa/2.0/legalcode, CC BY-SA 3.0 https://creativecommons.org/licenses/by-sa/3.0/legalcode, CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/legalcode, CC BY 2.0 https://creativecommons.org/licenses/by/2.0/legalcode, CC BY 3.0 https://creativecommons.org/licenses/by/3.0/legalcode, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/legalcode, CC0 https://creativecommons.org/publicdomain/zero/1.0/legalcode, Unsplash License https://unsplash.com/license

### MIT (llama.cpp)

    MIT License

    Copyright (c) 2023-2026 The ggml authors

    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.

### MIT (llama.rn)

    MIT License

    Copyright (c) 2023 Jhen-Jie Hong
    Permission is hereby granted, free of charge, to any person obtaining a copy
    of this software and associated documentation files (the "Software"), to deal
    in the Software without restriction, including without limitation the rights
    to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
    copies of the Software, and to permit persons to whom the Software is
    furnished to do so, subject to the following conditions:

    The above copyright notice and this permission notice shall be included in all
    copies or substantial portions of the Software.

    THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
    IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
    FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
    AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
    LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
    OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
    SOFTWARE.

### SIL Open Font License 1.1 (Plus Jakarta Sans)

    Copyright 2020 The Plus Jakarta Sans Project Authors (https://github.com/tokotype/PlusJakartaSans)

    This Font Software is licensed under the SIL Open Font License, Version 1.1.
    This license is copied below, and is also available with a FAQ at:
    http://scripts.sil.org/OFL


    -----------------------------------------------------------
    SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
    -----------------------------------------------------------

    PREAMBLE
    The goals of the Open Font License (OFL) are to stimulate worldwide
    development of collaborative font projects, to support the font creation
    efforts of academic and linguistic communities, and to provide a free and
    open framework in which fonts may be shared and improved in partnership
    with others.

    The OFL allows the licensed fonts to be used, studied, modified and
    redistributed freely as long as they are not sold by themselves. The
    fonts, including any derivative works, can be bundled, embedded, 
    redistributed and/or sold with any software provided that any reserved
    names are not used by derivative works. The fonts and derivatives,
    however, cannot be released under any other type of license. The
    requirement for fonts to remain under this license does not apply
    to any document created using the fonts or their derivatives.

    DEFINITIONS
    "Font Software" refers to the set of files released by the Copyright
    Holder(s) under this license and clearly marked as such. This may
    include source files, build scripts and documentation.

    "Reserved Font Name" refers to any names specified as such after the
    copyright statement(s).

    "Original Version" refers to the collection of Font Software components as
    distributed by the Copyright Holder(s).

    "Modified Version" refers to any derivative made by adding to, deleting,
    or substituting -- in part or in whole -- any of the components of the
    Original Version, by changing formats or by porting the Font Software to a
    new environment.

    "Author" refers to any designer, engineer, programmer, technical
    writer or other person who contributed to the Font Software.

    PERMISSION & CONDITIONS
    Permission is hereby granted, free of charge, to any person obtaining
    a copy of the Font Software, to use, study, copy, merge, embed, modify,
    redistribute, and sell modified and unmodified copies of the Font
    Software, subject to the following conditions:

    1) Neither the Font Software nor any of its individual components,
    in Original or Modified Versions, may be sold by itself.

    2) Original or Modified Versions of the Font Software may be bundled,
    redistributed and/or sold with any software, provided that each copy
    contains the above copyright notice and this license. These can be
    included either as stand-alone text files, human-readable headers or
    in the appropriate machine-readable metadata fields within text or
    binary files as long as those fields can be easily viewed by the user.

    3) No Modified Version of the Font Software may use the Reserved Font
    Name(s) unless explicit written permission is granted by the corresponding
    Copyright Holder. This restriction only applies to the primary font name as
    presented to the users.

    4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
    Software shall not be used to promote, endorse or advertise any
    Modified Version, except to acknowledge the contribution(s) of the
    Copyright Holder(s) and the Author(s) or with their explicit written
    permission.

    5) The Font Software, modified or unmodified, in part or in whole,
    must be distributed entirely under this license, and must not be
    distributed under any other license. The requirement for fonts to
    remain under this license does not apply to any document created
    using the Font Software.

    TERMINATION
    This license becomes null and void if any of the above conditions are
    not met.

    DISCLAIMER
    THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
    OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
    COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
    INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
    DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
    FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
    OTHER DEALINGS IN THE FONT SOFTWARE.

### Apache License 2.0 (Qwen3.5-0.8B)

Full text: https://www.apache.org/licenses/LICENSE-2.0.txt

### CC BY-NC 4.0 and CC BY 4.0

Full texts: https://creativecommons.org/licenses/by-nc/4.0/legalcode and https://creativecommons.org/licenses/by/4.0/legalcode
