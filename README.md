# LAN File Server — Centralized Ethernet Storage

A zero-dependency, **100% offline HTTP/TCP File Server** built with **Node.js, HTML, CSS, and Vanilla JavaScript** for demonstrating **Client–Server File Communication** across a Local Area Network (LAN) using an Ethernet switch and 3 laptops.

---

## Network Architecture & Topology

```text
                 ┌─────────────────────────────┐
                 │      Ethernet Switch        │
                 │  (Layer 2 • Star Topology)  │
                 └───┬──────────┬──────────┬───┘
      Straight-Through│          │          │Straight-Through
         RJ45 (T568B) │          │          │RJ45 (T568B)
                      │          │          │
       ┌──────────────▼──┐   ┌───▼──────────────┐   ┌──────────────▼──┐
       │   FILE SERVER   │   │     CLIENT 1     │   │     CLIENT 2    │
       │    (Linux)      │   │    (Windows)     │   │    (Windows)    │
       │  192.168.1.10   │   │   192.168.1.11   │   │   192.168.1.12  │
       │  Port: 8000     │   │  Browser Only    │   │  Browser Only   │
       └─────────────────┘   └──────────────────┘   └─────────────────┘
```

### IP Addressing Plan

| Role | Device / OS | Static IPv4 | Subnet Mask | Default Gateway |
| :--- | :--- | :--- | :--- | :--- |
| **File Server** | Laptop 1 (**Linux**) | `192.168.1.10` | `255.255.255.0` (`/24`) | *(blank)* |
| **Client 1** | Laptop 2 (**Windows**) | `192.168.1.11` | `255.255.255.0` (`/24`) | *(blank)* |
| **Client 2** | Laptop 3 (**Windows**) | `192.168.1.12` | `255.255.255.0` (`/24`) | *(blank)* |

> A matching Cisco Packet Tracer topology simulation is included in [`packet-tracer/network-group.pkt`](packet-tracer/network-group.pkt).

---

## Features

- **Zero External Dependencies:** Uses only built-in Node.js modules (`http`, `fs`, `path`, `os`) and offline local assets—works with **no internet connection**.
- **True HTTP File Operations:**
  - `PUT /api/files/:filename` — Streams uploaded files from any client directly into centralized `storage/` with version tracking (`v1`, `v2`, ...).
  - `GET /api/files/:filename` — Streams files back to any client for download.
  - `DELETE /api/files/:filename` — Removes files from centralized storage.
  - `GET /api/files` — Lists stored files with version, size, uploader IP, and timestamps.
- **Real-Time Data Synchronization (SSE + Client ACK):**
  - `GET /api/events` — Persistent **Server-Sent Events (SSE)** stream that broadcasts `CREATE`, `UPDATE`, and `DELETE` events instantly to all connected clients.
  - `POST /api/sync/ack` — Clients automatically send an acknowledgment (`ACK`) back to the server after applying each broadcasted update.
  - **Version Control & Conflict Resolution:** Every overwrite increments the file version (`v1` → `v2`); when two different clients modify the same filename, the server resolves it via **Last-Write-Wins** (timestamp + version) and logs the conflict resolution.
  - **Error Handling & Auto-Recovery:** Detects disconnects (`Reconnecting...` / `Offline`) and automatically resyncs state once connectivity returns.
- **Live Communication Logs:** Displays Client IP, method (`PUT`, `GET`, `DELETE`, `SYNC`, `ACK`), status code, payload size, and notes in both the web UI and the Linux server terminal.

---

## How Data Synchronization Works in This System

| Synchronization Stage | How Our LAN File Server Implements It |
| :--- | :--- |
| **1. Change Initiation** | A client uploads (`PUT`), updates (`PUT`), or deletes (`DELETE`) a file from the web dashboard. |
| **2. Client Notifies Server** | The browser sends an HTTP `PUT` or `DELETE` request with file data and metadata to `192.168.1.10:8000`. |
| **3. Server Processes Changes** | The Linux server atomically writes the file to `storage/`, updates `.metadata.json`, and increments the version (`v1`, `v2`, ...). |
| **4. Broadcasting Updates** | The server immediately pushes a `SYNC` event over **Server-Sent Events (`GET /api/events`)** to all connected clients. |
| **5. Clients Receive Updates** | Connected clients receive the broadcast in real time and refresh their file list immediately without manual reload. |
| **6. Conflict Resolution** | If two different clients upload the same filename, the server resolves it using **Last-Write-Wins** (latest timestamp + incremented version) and logs the conflict resolution. |
| **7. Acknowledgment (ACK)** | After applying the update, each client sends **`POST /api/sync/ack`** back to the server, logged as `ACK` in the Activity Log. |
| **8. Continuous Monitoring** | Persistent SSE connections continuously monitor for server-side changes in real time. |
| **9. Version Control** | Each stored file displays a live version badge (`v1`, `v2`, `v3`...) and includes `X-File-Version` headers on download. |
| **10. Error Handling** | Atomic temporary-file writes prevent corruption; the UI shows `Reconnecting...` / `Offline` on link loss and auto-resyncs on reconnect. |

---

## Project Structure

```text
lan-file-server/
├── server.js                      # Pure Node.js HTTP File Server (binds to 0.0.0.0:8000)
├── public/
│   ├── index.html                 # Dashboard UI (Dashboard, All Files, Upload, Activity, Server Info)
│   ├── style.css                  # Offline styling
│   └── app.js                     # Client-side GET / PUT / DELETE & live polling
├── storage/                       # Centralized file storage directory (files uploaded live here)
├── packet-tracer/
│   └── network-group.pkt          # Cisco Packet Tracer 3-laptop switch LAN simulation
├── SETUP.md                       # Quick-reference setup checklist
└── README.md                      # Full documentation & presentation guide
```

---

## Step-by-Step Setup Guide (Demo Day)

### 0. Physical Setup & Preparation
1. Connect all 3 laptops to the **Ethernet Switch** using **Straight-Through RJ45 (T568B)** cables.
2. **Turn Wi-Fi OFF on all 3 laptops.**
   - Prevents IP conflicts if Wi-Fi also uses `192.168.1.x`.
   - Proves 100% of traffic travels strictly through the Ethernet switch.

---

### 1. Configure the Server Laptop (Linux — `192.168.1.10`)

**A. Set Static IP:**
1. Open **Settings → Network → Wired** (click the **⚙️** icon).
2. Open the **IPv4** tab → select **Manual**.
3. Set:
   - **Address:** `192.168.1.10`
   - **Netmask:** `255.255.255.0`
   - **Gateway:** *(leave blank)*
4. Click **Apply**, then toggle Wired **Off → On**.
5. Verify in terminal:
   ```bash
   ip -4 addr
   ```

**B. Allow Port `8000` Through Firewall (if active):**
```bash
sudo ufw status
sudo ufw allow 8000/tcp
```

**C. Start the File Server:**
```bash
cd /home/nori/General/lan-file-server
node server.js
```
Keep this terminal visible during the presentation so evaluators can see live incoming requests.

---

### 2. Configure Client 1 & Client 2 (Windows — `192.168.1.11` & `192.168.1.12`)

> Clients do **not** need Node.js or any code installed—just a web browser.

1. Press **`Win + R`**, type **`ncpa.cpl`**, and press **Enter**.
2. Right-click **Ethernet → Properties**.
3. Double-click **Internet Protocol Version 4 (TCP/IPv4)**.
4. Select **Use the following IP address**:
   - **Client 1:** IP `192.168.1.11` | Subnet mask `255.255.255.0`
   - **Client 2:** IP `192.168.1.12` | Subnet mask `255.255.255.0`
   - Leave Default gateway & DNS blank → Click **OK → OK**.
5. Test connectivity in Command Prompt (`Win + R` → `cmd`):
   ```cmd
   ping 192.168.1.10
   ```
6. Open Chrome or Edge and visit:
   ```text
   http://192.168.1.10:8000
   ```

---

## How to Present Tomorrow (Step-by-Step Demo Script)

### 1. Introduce the Topology (~30 sec)
- Point to the physical setup: **3 laptops connected in a Star Topology through a Layer 2 Ethernet Switch** using crimped straight-through RJ45 cables.
- Explain the roles: **1 Linux Laptop = Centralized File Server (`192.168.1.10`)**, **2 Windows Laptops = Clients (`192.168.1.11`, `192.168.1.12`)**.
- Briefly show the Cisco Packet Tracer simulation (`packet-tracer/network-group.pkt`) as the logical blueprint.

### 2. Verify Network Connectivity (~20 sec)
- On Client 1 (`192.168.1.11`), run `ping 192.168.1.10` to verify Layer 3 (IPv4/ICMP) connectivity through the switch (`time<1ms`).

### 3. Show Client–Server Connection (~20 sec)
- Open `http://192.168.1.10:8000` on **both Windows laptops**.
- Point out the top-right **Client IP** indicator:
  - Client 1 shows **`192.168.1.11`**
  - Client 2 shows **`192.168.1.12`**
- Show the **Linux Server terminal** logging both `GET /` connections in real time.

### 4. Demonstrate File Send (`PUT`), Broadcast (`SYNC`), and Confirmation (`ACK`) (~30 sec)
- On **Client 1**, click **`Quick Upload (PUT)`** and upload a sample file (e.g., `notes.txt` or an image).
- Highlight the full real-time synchronization chain on the Linux server terminal & **Recent Activity**:
  1. **`PUT /api/files/notes.txt → 201`** (Client 1 notifies server; stored as **`v1`**)
  2. **`SYNC Broadcast CREATE (v1)`** (Server broadcasts update to all connected clients via SSE)
  3. **`ACK Confirmed CREATE sync (v1)`** (Client 2 acknowledges it received and applied the update)

### 5. Demonstrate File Receive (`GET`), Versioning & Conflict Resolution (`v2`) (~40 sec)
- On **Client 2 (`192.168.1.12`)**, point out that `notes.txt (v1)` appeared **instantly** via SSE sync—click it (or **`GET`**) to download (`GET /api/files/notes.txt → 200 OK`).
- *(Bonus for Data Sync rubric)* Have **Client 2** upload a file with the **same filename** (`notes.txt`):
  - Show the version increment to **`v2`** and the **`Conflict resolved (Last-Write-Wins)`** entry in the live log, followed by `SYNC` broadcast and Client 1's `ACK`!
- *(Optional)* Click **Delete** to demonstrate **`DELETE /api/files/notes.txt → 200 OK`** + `SYNC` broadcast.

---

## Quick Q&A Cheat Sheet

| Likely Question | Short, Clear Answer |
| :--- | :--- |
| **Why is a laptop acting as a server?** | A server is a **software role**, not just rack hardware. Any device with storage and a network interface running server software that listens for and responds to client requests acts as a server. |
| **Why did you set Static IPs?** | A Layer 2 switch has no **DHCP server** (unlike a router). Without static IPs on the same subnet (`192.168.1.0/24`), the laptops cannot reliably address each other. |
| **Why mix Linux and Windows?** | Networking protocols (**Ethernet, IPv4, TCP, HTTP**) are OS-independent standards. Running a Linux server with Windows clients demonstrates cross-platform interoperability—just like real production networks. |
| **What protocols are used?** | **Ethernet (Layer 2)** via the switch, **IPv4 (Layer 3)** for addressing, **TCP (Layer 4)** for reliable delivery on port `8000`, and **HTTP (Layer 7)** (`GET`, `PUT`, `DELETE`) for file transfers. |

---

## Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| `ping 192.168.1.10` fails | Check switch power & green link lights on all 3 cables; verify subnet mask is `255.255.255.0` on all laptops; turn Wi-Fi **OFF**. |
| `ping` works, but browser won't load | Allow port `8000` on the server firewall (`sudo ufw allow 8000/tcp`) and verify `node server.js` is running. |
| After demo, Ethernet has no internet at home | Switch IPv4 settings back to **Automatic (DHCP)** on all 3 laptops. |
