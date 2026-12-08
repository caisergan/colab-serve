import type { ModelFamily } from "@/types";

/**
 * Quick-start recipes per model. Each recipe is a partial preset merged over the
 * model's built-in defaults; values mirror the command lines documented in README
 * (e.g. `./start.sh qwen4-nvfp4 --profile concur`, `./start.sh glm53 2.51 --profile concur`).
 */
export type RecipeIcon = "solo" | "swarm" | "context" | "quality" | "lean" | "vision" | "fast" | "debug";

export interface Recipe {
  id: string;
  name: string;
  /** Short audience chip, e.g. "1–4 agents" */
  tag: string;
  description: string;
  icon: RecipeIcon;
  /** Expected outcome shown under the card */
  expect: string;
  values: Record<string, unknown>;
  recommended?: boolean;
}

export const RECIPES: Record<ModelFamily, Recipe[]> = {
  "qwen4-nvfp4": [
    {
      id: "solo",
      name: "Single agent",
      tag: "1–4 agents",
      icon: "solo",
      recommended: true,
      description: "Lowest latency per stream. Marlin W4A16 + DFlash2, lossless KV.",
      expect: "~130–200 tok/s per stream",
      values: { profile: "speed", spec: "dflash", ctx: 262144, kv: "bf16", moe_backend: "auto", hicache_gb: 0 },
    },
    {
      id: "swarm",
      name: "Multi-agent swarm",
      tag: "8–32 agents",
      icon: "swarm",
      description: "CUTLASS W4A4 for peak batched throughput, host-RAM HiCache keeps every agent's prefix warm.",
      expect: "450–775 tok/s aggregate · 95–99% cache hits",
      values: { profile: "concur", spec: "dflash", ctx: 262144, kv: "bf16", moe_backend: "auto", hicache_gb: "auto" },
    },
    {
      id: "long",
      name: "Long context",
      tag: "whole-repo",
      icon: "context",
      description: "1M token window with up to 120 GiB of RAM-backed KV for huge codebases or long transcripts.",
      expect: "1M ctx · slower prefill",
      values: { profile: "speed", spec: "dflash", ctx: 1048576, kv: "bf16", moe_backend: "auto", hicache_gb: "auto" },
    },
    {
      id: "capacity",
      name: "Max KV capacity",
      tag: "many long sessions",
      icon: "lean",
      description: "FP8 KV roughly doubles the token pool so many 512K sessions can stay resident at once.",
      expect: "~2× KV tokens · tiny quality cost",
      values: { profile: "concur", spec: "dflash", ctx: 524288, kv: "fp8_e4m3", moe_backend: "auto", hicache_gb: 96 },
    },
    {
      id: "safe",
      name: "Safe mode",
      tag: "debugging",
      icon: "debug",
      description: "No speculative decoding, no HiCache. Use it to tell whether an output problem comes from the drafter.",
      expect: "~70–90 tok/s · simplest path",
      values: { profile: "speed", spec: "none", ctx: 131072, kv: "bf16", moe_backend: "auto", hicache_gb: 0 },
    },
  ],
  qwen4: [
    {
      id: "solo",
      name: "Single agent",
      tag: "1–4 agents",
      icon: "solo",
      recommended: true,
      description: "Q8_0 with built-in MTP and 4 unified slots. Vision and the Web UI stay on.",
      expect: "Fast single stream · any GPU",
      values: { quant: "q8_0", ctx: 131072, reasoning: "auto", vision: true, mtp: true, profile: "speed", kv: "q8_0", gpu: "auto" },
    },
    {
      id: "swarm",
      name: "Multi-agent",
      tag: "up to 8 agents",
      icon: "swarm",
      description: "8 unified KV slots sharing a 262K pool, so parallel agents reuse each other's prefix cache.",
      expect: "8 slots · shared 262K pool",
      values: { quant: "q8_0", ctx: 262144, reasoning: "auto", vision: true, mtp: true, profile: "concur", kv: "q8_0", gpu: "auto" },
    },
    {
      id: "vision",
      name: "Vision & screenshots",
      tag: "multimodal",
      icon: "vision",
      description: "mmproj BF16 projector plus reasoning, for UI screenshots, diagrams and image Q&A.",
      expect: "+0.9 GB VRAM",
      values: { quant: "q8_0", ctx: 131072, reasoning: "on", vision: true, mtp: true, profile: "speed", kv: "q8_0", gpu: "auto" },
    },
    {
      id: "fast",
      name: "Fast replies",
      tag: "no thinking",
      icon: "fast",
      description: "Reasoning off with MTP, for autocomplete-style edits, compaction and quick Q&A.",
      expect: "Lowest time-to-answer",
      values: { quant: "q8_0", ctx: 65536, reasoning: "off", vision: false, mtp: true, profile: "speed", kv: "q8_0", gpu: "auto" },
    },
    {
      id: "long",
      name: "Long context",
      tag: "524K",
      icon: "context",
      description: "AD-Q6_K frees VRAM for a 524K unified KV window at nearly the same quality.",
      expect: "524K ctx · 91.5% quality",
      values: { quant: "q6_k", ctx: 524288, reasoning: "auto", vision: true, mtp: true, profile: "speed", kv: "q8_0", gpu: "G4" },
    },
    {
      id: "lean",
      name: "H100 / A100 fallback",
      tag: "G4 busy",
      icon: "lean",
      description: "AD-Q4_K_M fits comfortably on 80 GB cards when Colab has no G4 capacity.",
      expect: "38.6 GB weights · 90.5% quality",
      values: { quant: "q4_k_m", ctx: 131072, reasoning: "auto", vision: true, mtp: true, profile: "speed", kv: "q8_0", gpu: "H100" },
    },
  ],
  glm53: [
    {
      id: "agents",
      name: "2–4 agents (Smart)",
      tag: "recommended",
      icon: "swarm",
      recommended: true,
      description: "sc_3.10bpw self-calibrated weights with 4 batched Multi-DFlash2 Q6_K slots (T≤32), 64K VRAM KV, 32 RAM checkpoints & /dev/shm slots.",
      expect: "sc_3.10bpw · 4 slots · high cache",
      values: { variant: "stock", tier: "3.05", profile: "agents", ctx: 131072, engine: "v3", kv: "auto", gpu: "G4" },
    },
    {
      id: "agents-uncensored",
      name: "2–4 agents (Uncensored)",
      tag: "abliterated",
      icon: "swarm",
      description: "MikeRoz 3.05 bpw abliterated weights on the same 4-slot batched Multi-DFlash2 Q6_K engine, 64K VRAM KV & RAM checkpoint stack.",
      expect: "3.05bpw · 4 slots · abliterated",
      values: { variant: "uncensored", tier: "3.05", profile: "agents", ctx: 131072, engine: "v3", kv: "auto", gpu: "G4" },
    },
    {
      id: "solo",
      name: "Single agent",
      tag: "fastest",
      icon: "solo",
      description: "sc_2.60bpw self-calibrated EXL3 on a dedicated slot with Multi-DFlash2 and k8v4 KV for peak solo speed.",
      expect: "99–188 tok/s solo",
      values: { variant: "stock", tier: "2.51", profile: "single", ctx: 131072, engine: "v3", kv: "auto", gpu: "G4" },
    },
    {
      id: "swarm",
      name: "8-agent swarm",
      tag: "8 agents",
      icon: "swarm",
      description: "8-slot batched, CUDA-graphed Multi-DFlash2 with int8 streaming KV for dense parallel coding swarms.",
      expect: "141–165+ tok/s aggregate (c=8)",
      values: { variant: "stock", tier: "2.51", profile: "concur", ctx: 131072, engine: "v3", kv: "int8", gpu: "G4" },
    },
    {
      id: "max",
      name: "Max quality",
      tag: "hardest tasks",
      icon: "quality",
      description: "sc_4.10bpw self-calibrated Q4-class fidelity across 4 batched agent slots for the hardest refactors and reasoning.",
      expect: "156.3 GiB · Q4-class · 4 slots",
      values: { variant: "stock", tier: "4.05", profile: "agents", ctx: 131072, engine: "v3", kv: "auto", gpu: "G4" },
    },
    {
      id: "long",
      name: "Big prompts",
      tag: "262K · prefill",
      icon: "context",
      description: "sc_3.10bpw with TF32/BF16-TC prefill and int8 streaming KV across 4 slots for 262K-token codebase dumps.",
      expect: "Fast TC prefill · 262K ctx",
      values: { variant: "stock", tier: "3.05", profile: "agents", ctx: 262144, engine: "v3", kv: "int8", gpu: "G4" },
    },
  ],
  ds41: [
    {
      id: "solo",
      name: "Single agent",
      tag: "1 slot",
      icon: "solo",
      recommended: true,
      description: "xs2 DSpark drafter on one slot: the maximum 748B intelligence for one agent.",
      expect: "Highest raw capability",
      values: { drafter: "xs2", ctx: 131072, profile: "single", gpu: "G4" },
    },
    {
      id: "swarm",
      name: "Multi-agent",
      tag: "4 slots",
      icon: "swarm",
      description: "4 concurrent slots with SLOT_KEEP=1, so each agent keeps its KV between turns.",
      expect: "4 parallel sessions",
      values: { drafter: "xs2", ctx: 131072, profile: "concur", gpu: "G4" },
    },
    {
      id: "long",
      name: "Long context",
      tag: "262K",
      icon: "context",
      description: "262K window on a single slot for whole-repo reasoning.",
      expect: "262K ctx · 1 slot",
      values: { drafter: "xs2", ctx: 262144, profile: "single", gpu: "G4" },
    },
    {
      id: "lean",
      name: "Lean memory",
      tag: "no drafter",
      icon: "lean",
      description: "Disables the drafter to free about 4 GB of VRAM. Slower decode, same output quality.",
      expect: "−4.25 GB · slower",
      values: { drafter: "none", ctx: 131072, profile: "single", gpu: "G4" },
    },
  ],
};

export function recipeValues(recipe: Recipe, defaults: Record<string, unknown>) {
  return { ...defaults, ...recipe.values };
}
