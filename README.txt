Ragdoll Hoops Online

Requires Node.js 18 or newer.
Run npm start in this folder, then open http://localhost:3000
For internet play, deploy this entire folder to a Node hosting service.
Set its start command to npm start and use the public HTTPS URL it provides.
Both players open the same URL, choose Online 1v1, and share the room code.
For LAN play, open http://HOST-LAN-IP:3000 on both devices and allow port 3000.

The room host simulates physics. The server relays inputs and snapshots.
This prototype uses in-memory rooms and trusts the host. Rooms expire after
two minutes of inactivity. It has no accounts, matchmaking or anti-cheat.
Player saves remain in each browser's local storage.
