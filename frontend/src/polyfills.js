// @ton/core expects a global Buffer in the browser.
import { Buffer } from 'buffer';
if (!window.Buffer) window.Buffer = Buffer;
