import { z } from "zod";

export const idSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,47}$/);
export const nodeSchema = z.object({
  id: idSchema,
  label: z.string().trim().min(1).max(64).refine((value) => value.split(/\s+/).length <= 4, "Node labels must contain at most 4 words"),
  shape: z.enum(["rectangle", "diamond", "ellipse"]),
  drillable: z.boolean().default(false),
}).strict();
export const edgeSchema = z.object({
  id: idSchema,
  from_id: z.string(),
  to_id: z.string(),
  label: z.string().max(64).default(""),
  allow_self_loop: z.boolean().default(false),
}).strict().superRefine((edge, context) => {
  if (edge.from_id === edge.to_id && !edge.allow_self_loop) {
    context.addIssue({ code: "custom", message: `Self-loop ${edge.id} requires allow_self_loop=true` });
  }
});
export const stepSchema = z.object({
  step: z.number().int().min(1).max(8),
  title: z.string().min(1).max(100),
  caption: z.string().min(1).max(700),
  hinglish_analogy: z.string().max(700).nullable().optional(),
  exam_point: z.string().max(700).nullable().optional(),
  add_nodes: z.array(nodeSchema).max(12).default([]),
  add_edges: z.array(edgeSchema).max(24).default([]),
  highlight_ids: z.array(z.string()).max(24).default([]),
}).strict();

export const graphBoardSchema = z.object({
  topic: z.string().trim().min(1).max(160),
  level: z.enum(["school", "undergrad", "gate", "exam"]),
  language: z.enum(["en", "hinglish"]),
  steps: z.array(stepSchema).min(1).max(8),
}).strict().superRefine((board, context) => {
  const nodes = new Set<string>();
  const edges = new Set<string>();
  board.steps.forEach((step, index) => {
    if (step.step !== index + 1) context.addIssue({ code: "custom", path: ["steps", index, "step"], message: `Expected sequential step ${index + 1}` });
    const stepNodeIds = step.add_nodes.map((node) => node.id);
    const stepEdgeIds = step.add_edges.map((edge) => edge.id);
    if (new Set(stepNodeIds).size !== stepNodeIds.length) context.addIssue({ code: "custom", path: ["steps", index, "add_nodes"], message: "Duplicate node ID within step" });
    if (new Set(stepEdgeIds).size !== stepEdgeIds.length) context.addIssue({ code: "custom", path: ["steps", index, "add_edges"], message: "Duplicate edge ID within step" });
    const available = new Set([...nodes, ...stepNodeIds]);
    step.add_nodes.forEach((node, nodeIndex) => {
      if (nodes.has(node.id)) context.addIssue({ code: "custom", path: ["steps", index, "add_nodes", nodeIndex, "id"], message: `Duplicate node ID ${node.id}` });
    });
    if (nodes.size + stepNodeIds.length > 12) context.addIssue({ code: "custom", path: ["steps", index, "add_nodes"], message: "Cumulative graph exceeds 12 nodes" });
    step.add_edges.forEach((edge, edgeIndex) => {
      if (edges.has(edge.id)) context.addIssue({ code: "custom", path: ["steps", index, "add_edges", edgeIndex, "id"], message: `Duplicate edge ID ${edge.id}` });
      [edge.from_id, edge.to_id].forEach((endpoint) => {
        if (!available.has(endpoint)) context.addIssue({ code: "custom", path: ["steps", index, "add_edges", edgeIndex], message: `Orphan edge ${edge.id}: ${endpoint} is unknown or belongs to a future step` });
      });
    });
    stepNodeIds.forEach((id) => nodes.add(id));
    stepEdgeIds.forEach((id) => edges.add(id));
    step.highlight_ids.forEach((id, highlightIndex) => {
      if (!nodes.has(id) && !edges.has(id)) context.addIssue({ code: "custom", path: ["steps", index, "highlight_ids", highlightIndex], message: `Highlight ${id} is not visible at this step` });
    });
  });
  if (nodes.size === 0) context.addIssue({ code: "custom", path: ["steps"], message: "Board must contain at least one node" });
});

export const boardSchema = z.object({
  topic: z.string().trim().min(1).max(160),
  level: z.enum(["school", "undergrad", "gate", "exam"]),
  language: z.enum(["en", "hinglish"]),
  steps: z.array(stepSchema).min(1).max(8),
  board_id: z.string(),
  owner_id: z.string().optional(),
  syllabus_id: z.string().nullable().optional(),
  topic_id: z.string().nullable().optional(),
  unit_number: z.number().nullable().optional(),
  parent_board_id: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
}).strict().superRefine((board, context) => {
  const checked = graphBoardSchema.safeParse({ topic: board.topic, level: board.level, language: board.language, steps: board.steps });
  if (!checked.success) checked.error.issues.forEach((issue) => context.addIssue({ code: "custom", message: issue.message, path: issue.path }));
});
export const topicSchema = z.object({
  topic_id: z.string(), title: z.string(), subtopics: z.array(z.string()).default([]),
  exam_weight: z.enum(["high", "medium", "low"]), board_id: z.string().nullable().default(null),
});
export const syllabusSchema = z.object({
  syllabus_id: z.string(), course_title: z.string(), created_at: z.string().nullable().optional(),
  units: z.array(z.object({ unit_number: z.number().int(), title: z.string(), topics: z.array(topicSchema) })),
  duplicate: z.boolean().optional(),
});
export const boardRequestSchema = z.object({
  topic: z.string().trim().min(2).max(160).refine((value) => !/[\x00-\x1f\x7f]/.test(value), "Control characters are not allowed"),
  level: z.enum(["school", "undergrad", "gate", "exam"]).default("undergrad"),
  language: z.enum(["en", "hinglish"]).default("en"),
  syllabus_id: z.string().nullable().optional(), topic_id: z.string().nullable().optional(),
});
export const impactSchema = z.object({
  node_id: z.string(), node_label: z.string(), broken_node_ids: z.array(z.string()),
  broken_edge_ids: z.array(z.string()), explanation: z.string(), overlay_step: stepSchema,
});
export const progressSchema = z.object({ board_id: z.string(), last_step: z.number().int(), completed: z.boolean(), language: z.enum(["en", "hinglish"]) });

export type GraphNode = z.infer<typeof nodeSchema>;
export type GraphEdge = z.infer<typeof edgeSchema>;
export type GraphStep = z.infer<typeof stepSchema>;
export type GraphBoard = z.infer<typeof graphBoardSchema>;
export type Board = z.infer<typeof boardSchema>;
export type Syllabus = z.infer<typeof syllabusSchema>;
export type SyllabusTopic = z.infer<typeof topicSchema>;
export type BoardRequest = z.infer<typeof boardRequestSchema>;
export type Impact = z.infer<typeof impactSchema>;
export type StudyProgress = z.infer<typeof progressSchema>;
export type DisplayMode = "plain" | "hinglish" | "exam";
