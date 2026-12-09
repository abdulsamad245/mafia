const base = "http://localhost:3000/api";
async function call(method, path, token, body) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} ${JSON.stringify(json)}`);
  return json;
}
const room = await call("POST", "/rooms", null, { playerCount: 4, mafiaCount: 1, roundCount: 2 });
const players = [];
for (const name of ["Alice", "Bob", "Charlie", "Dana"]) {
  players.push({ name, ...(await call("POST", `/rooms/${room.code}/join`, null, { displayName: name })) });
}
await call("POST", `/rooms/${room.code}/start-picking`, room.organizerToken);
for (let i = 0; i < players.length; i++) {
  await call("POST", `/rooms/${room.code}/cards/${i + 1}`, players[i].playerToken);
}
await call("POST", `/rooms/${room.code}/voting/open`, room.organizerToken);
await call("POST", `/rooms/${room.code}/ballot`, players[0].playerToken, {
  round: 1,
  targetId: players[1].playerId,
});
const org = await call("GET", `/rooms/${room.code}`, room.organizerToken);
const alice = await call("GET", `/rooms/${room.code}`, players[0].playerToken);
console.log(
  JSON.stringify(
    {
      code: room.code,
      orgToken: room.organizerToken,
      aliceToken: players[0].playerToken,
      aliceId: players[0].playerId,
      tally: org.organizer.tally,
      accused: alice.yourBallot,
      phase: org.room.phase,
    },
    null,
    1
  )
);
