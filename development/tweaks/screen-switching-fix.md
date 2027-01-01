# Screen Switching Fix

Patches the MMUI `onmessage` handler in `/jci/gui/framework/js/Websockets.js` on firmware 74.00.324.

## The stock problem

MMUI sends `ctxtChg`, `focusStack` and `transition` messages with one sequence byte (0-127) at the end. The handler
strips the byte and uses it to reorder messages through `_waitMsgArray`:

- `GUIIFM_SendDataToGUI` in `libjciguiifm.so` raises the number only for `ctxtChg`; the other two carry the latest one.
- Usual sequences (`ctxtChg`, `focusStack`, `transition`, and a focus change without a new context) are delivered.
- A `transition` that comes before the `focusStack` of its number is queued. So is a `focusStack` that
  is the first message the GUI gets when the number is not 0.
- While the queue is not empty, a `ctxtChg` with a new number is queued too, until a flush at the 50th message.
- The flush passes `[message, number]` pairs to `JSON.parse`, so queued `focusStack` and `transition` messages are lost.
- `_isStack` and `_delStack` are plain functions called as methods. The `TypeError` comes after the current message
  was delivered, so the common log error alone does not show a loss. The warning `push message to waitMsgArray` does.

## The change

The handler delivers the message right after removing the byte and returns. The queue code stays in the file, unused, which
keeps the diff small. Arrival order is the send order: the sender numbers and sends under one mutex (`messageMutex`), over
one WebSocket.

## Firmware

`Websockets.js` is identical in 74.00.324 EU, NA, JP and ADR. In 74.00.331, 332 and 333 (ADR) Mazda replaced the handler:
the sender numbers every message and the GUI has a queue with a 2-second timeout. That handler cannot be copied to
74.00.324, because it waits for numbers that the 74.00.324 sender never sends. The tweak does not support later firmware.

## Evidence

- Isolated: `tests/tweaks/screen-switching-fix/behavior.cjs` runs the diff in a synthetic model of the handler.
- Emulated: the stock and the patched 74.00.324 file replayed the same sequences in desktop Opera 12.16. The stock file lost
  messages in the cases above, the patched file delivered all of them in order.
- Vehicle: not tested yet. The logs collected so far show the `TypeError` often but never the queue warning, so how often
  a car loses messages, and which stuck screens this fixes, is not known.
