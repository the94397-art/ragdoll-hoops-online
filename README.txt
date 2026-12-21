Ragdoll Hoops Online v3
Deploy index.html, server.cjs and package.json together.
Build command: npm install
Start command: npm start
Local testing: npm start, then open http://localhost:3000

Both players must use the updated server and page.
This version streams updates, smooths remote movement and bounds local
movement extrapolation. The host remains authoritative. Internet delay
still affects actions. Rooms are in memory and trust the host.
