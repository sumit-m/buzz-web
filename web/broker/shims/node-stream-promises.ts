// node:stream/promises for the broker.
import "./node-stream.ts";
import { promises } from "readable-stream";

export const { pipeline, finished } = promises;
export default promises;
