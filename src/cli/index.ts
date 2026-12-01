#!/usr/bin/env node
import { getShelfInfo } from "../core/index.js";

const info = getShelfInfo();
console.log(`${info.name} v${info.version}`);
