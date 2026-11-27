# Third-party notices

RipeWise is a non-commercial university project. It uses the models, software, data and fonts below under their own licences. The RipeWise add-on model is licensed **CC BY-NC 4.0: non-commercial use only.** The licence of the RipeWise source code itself has not been chosen yet, so no root LICENSE file exists.

Facts below were checked against the publisher pages on 27 November 2026. Where two sources disagree, the stricter licence is applied.

## Models

### RipeWise ripeness add-ons (fine-tuned model)
- Four LoRA add-ons (GGUF) for Qwen3.5-0.8B, by timo6677 (Hugging Face) / Lion504 (GitHub). Release `371805bfbc6e7e3dc67adb8d2136d657d7a41f3e`.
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

BananaImageBD article: Data in Brief, https://doi.org/10.1016/j.dib.2024.111239. The Unified Tomato dataset merges Tomato Defects (Universitas Hasanuddin), tomato-sxsc7 (Dai Tran Van), tomato_count_project (canberk), tomato-v1 (papapeto), tomato-detection-sorting and tomato-classification.

CC BY 4.0 text: https://creativecommons.org/licenses/by/4.0/legalcode

## Font

### Plus Jakarta Sans
- Copyright 2020 The Plus Jakarta Sans Project Authors (https://github.com/tokotype/PlusJakartaSans). No Reserved Font Name.
- Licence: **SIL Open Font License 1.1**, https://openfontlicense.org/ (full text below). Bundled through the npm package `@expo-google-fonts/plus-jakarta-sans`.

## Guide and nutrition data

- Ripeness guides cite United States Department of Agriculture publications (AMS grade standards and visual aids, FNS and ARS pages). The sources are listed in each guide inside the app. Works of the US federal government are in the public domain (17 U.S.C. 105). This could not be re-checked on usda.gov (the site refused the request), so it rests on the statute.
- Nutrition values (per 100 g) are cached from the Fruityvice web service, https://www.fruityvice.com. The site calls it free to use but states no licence or attribution terms. Treat as unresolved; the owner may want to replace it with USDA FoodData Central (CC0 1.0) values.

## Illustration

- `mobile/assets/banana-editorial.png` is an illustration created with an image generation tool. Its embedded C2PA content credentials, checked on 27 November 2026, mark it as AI-generated media (digital source type "trainedAlgorithmicMedia", issuer OpenAI).

## Licence texts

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
