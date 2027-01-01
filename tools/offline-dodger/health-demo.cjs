"use strict"

const {auditHealth} = require("./health-ledger.cjs")
// Arbitrary units and fictional example events. No item or game mechanic is being modeled.
const initial = {hp:75, maxHp:100}
const manualRecord = [
  {time:0.1, type:"damage", amount:30},
  {time:0.3, type:"heal", amount:200},
  {time:0.5, type:"setMax", amount:110},
  {time:0.7, type:"damage", amount:101},
  {time:1, type:"heal", amount:110}
]
console.log(JSON.stringify({
  source:"synthetic resource accounting; no game connection or item constants",
  initial,
  manualRecord,
  ...auditHealth(initial, manualRecord)
}, null, 2))
