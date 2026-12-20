export const modelPath = "onnx-community/SmolLM2-135M-Instruct-ONNX-MHA";

export type ReplyRequest = { message: string; clock: string; modelBase: string };
export type ReplyUpdate =
  | { type: "loading" | "generating" }
  | { type: "reply" | "error"; text: string };
