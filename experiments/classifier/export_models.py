"""Export the candidate's files: outline model (ONNX) and the regression weights (JSON) into $OUT/ckpt."""

import candidate as cd
import torch
from common import OUT_DIR


class Wrap(torch.nn.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m

    def forward(self, x):
        return self.m(x)["out"]


if __name__ == "__main__":
    m = cd.load_seg().cpu().eval()
    torch.onnx.export(
        Wrap(m),
        torch.randn(1, 3, 256, 256),
        f"{OUT_DIR}/ckpt/seg_lraspp.onnx",
        input_names=["input"],
        output_names=["logits"],
        opset_version=17,
        dynamo=False,
    )
    cd.export_json(cd.candidate_from_cache())
    print("wrote", f"{OUT_DIR}/ckpt/seg_lraspp.onnx", cd.LR_JSON)
