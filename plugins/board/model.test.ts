import { expect, it } from "vitest";
import {
  addDays,
  type Board,
  dayLabel,
  dayString,
  dueBuckets,
  type Lane,
  landing,
  swimlaneChanges,
  swimlanesOf,
  type Task,
  withMove,
} from "./model";

const task = (id: string, rest: Partial<Task> = {}): Task => ({
  id,
  project_id: "p",
  lane_id: "todo",
  number: 1,
  title: id,
  notes: "",
  status: "todo",
  priority: "none",
  due_date: null,
  created_at: 0,
  completed_at: null,
  label_ids: [],
  kind: "task",
  module_id: null,
  agent: "",
  agent_session: "",
  ...rest,
});

it("counts days where the viewer is, across months and clock changes", () => {
  expect(dayString(new Date(2026, 11, 31, 23, 59))).toBe("2026-12-31");
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
  expect(dayLabel("2027-01-01", "2026-12-31")).toBe("Tomorrow");
});

it("tells overdue from due this week, and leaves finished tasks out", () => {
  const today = "2026-12-22";
  const { overdue, week } = dueBuckets(
    [
      task("in a week", { due_date: "2026-12-29" }),
      task("today", { due_date: today }),
      task("late", { due_date: "2026-12-21" }),
      task("later", { due_date: "2026-12-30" }),
      task("finished", { due_date: "2026-12-01", status: "done" }),
      task("undated"),
    ],
    today,
  );
  expect(overdue.map(({ id }) => id)).toEqual(["late"]);
  expect(week.map(({ id }) => id)).toEqual(["today", "in a week"]);
});

it("drops a card beside the one shown there, not over hidden ones", () => {
  const [a, hidden, b, c] = ["a", "hidden", "b", "c"].map((id) => task(id));
  const board = { tasks: [a, hidden, b, c] } as unknown as Board;
  const lane: Lane = {
    id: "todo",
    project_id: "p",
    name: "To do",
    status: "todo",
  };
  const order = (moved: string, slot: number, shown: Task[]) => {
    const rest = board.tasks.filter(({ id }) => id !== moved);
    const spot = landing(slot, shown, rest);
    return withMove(board, moved, lane, spot).tasks.map(({ id }) => id);
  };
  const [first, , second, third] = board.tasks as [Task, Task, Task, Task];
  expect(order("c", 1, [first, second])).toEqual(["a", "hidden", "c", "b"]);
  expect(order("a", 2, [second, third])).toEqual(["hidden", "b", "c", "a"]);
  expect(order("a", 0, [])).toEqual(["hidden", "b", "c", "a"]);
});

it("gives a dropped task what its swimlane stands for", () => {
  const labels = ["bug", "design"].map((id) => ({
    id,
    project_id: "p",
    name: id,
    color: "red",
  }));
  const [bug, design, none] = swimlanesOf("label", [], labels);
  const labelled = task("a", { label_ids: ["other", "bug"] });
  expect(swimlaneChanges(labelled, bug, design)).toEqual({
    label_ids: ["other", "design"],
  });
  expect(swimlaneChanges(labelled, bug, none)).toEqual({ label_ids: [] });
  expect(swimlaneChanges(labelled, bug, bug)).toEqual({});
});
