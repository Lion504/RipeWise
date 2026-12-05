// The model release the app downloads. Pinned to one commit of the Hugging Face
// repository, never to a branch, so every phone gets the same bytes. Sizes and
// SHA-256 values are the repository's own (LFS) values at that commit.
export const MODEL_REPO = "timo6677/qwen3.5-0.8b-fruit-ripeness-lora";
export const MODEL_REVISION = "aca54ebe8b75a2209fb956e097c9e76d5794ff43";

export type ModelFile = { path: string; size: number; sha256: string };

export const MODEL_FILES: ModelFile[] = [
  {
    path: "base/Qwen3.5-0.8B-Q4_K_M.gguf",
    size: 541903744,
    sha256: "064f849039761d364d8139b76628fd18a52be6173a40818f1e33e676c444ccc1",
  },
  {
    path: "base/mmproj-BF16.gguf",
    size: 207346528,
    sha256: "d312c4d02fd46eea7a16e4f3bbb58840e6222209322ca1e33ca03247ad8935d6",
  },
  {
    path: "addons/fruit_naming.gguf",
    size: 12792832,
    sha256: "2d972c20c5ff45eaea047877c9c7cb259570f079e8a9170f8457fa651c6c0501",
  },
  {
    path: "addons/banana_stage.gguf",
    size: 25572352,
    sha256: "a04e4f19aa78f2d4417dc329298923fd4c6b1391554702595fc9c8800734a4f6",
  },
  {
    path: "addons/apple_stage.gguf",
    size: 12792832,
    sha256: "ff1bf0869a0136b5ce69f130cd8f5803c76ed3ab51b75a48e8354491f3302d47",
  },
  {
    path: "addons/tomato_stage.gguf",
    size: 12792832,
    sha256: "18a1548343be51320c558ecb13bf5d921dc5b57f8e00ef462b74471f20bce083",
  },
];

/**
 * Checksums of the first release (371805b). Phones that downloaded it have no
 * record of what they hold, so files without a record are taken to be these.
 */
export const FIRST_RELEASE_SHA256: Record<string, string> = {
  "base/Qwen3.5-0.8B-Q4_K_M.gguf":
    "064f849039761d364d8139b76628fd18a52be6173a40818f1e33e676c444ccc1",
  "base/mmproj-BF16.gguf":
    "d312c4d02fd46eea7a16e4f3bbb58840e6222209322ca1e33ca03247ad8935d6",
  "addons/fruit_naming.gguf":
    "5b00b46a3f942876527d08427b2014cdff151cd3f4614f567fbcb7f35ee61ab3",
  "addons/banana_stage.gguf":
    "a04e4f19aa78f2d4417dc329298923fd4c6b1391554702595fc9c8800734a4f6",
  "addons/apple_stage.gguf":
    "ff1bf0869a0136b5ce69f130cd8f5803c76ed3ab51b75a48e8354491f3302d47",
  "addons/tomato_stage.gguf":
    "18a1548343be51320c558ecb13bf5d921dc5b57f8e00ef462b74471f20bce083",
};

export const MODEL_TOTAL_BYTES = MODEL_FILES.reduce((n, f) => n + f.size, 0);
/** For screens: decimal megabytes, as phones and download sites count. */
export const MODEL_TOTAL_MB = Math.round(MODEL_TOTAL_BYTES / 1e6);

export function fileUrl(file: ModelFile): string {
  return `https://huggingface.co/${MODEL_REPO}/resolve/${MODEL_REVISION}/${file.path}`;
}
