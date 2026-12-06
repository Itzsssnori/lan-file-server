# LAN File Server — Demo-Day Setup Guide

A zero-dependency, 100% offline **HTTP File Server** built with Node.js, HTML, CSS, and JavaScript for demonstrating **Client–Server File Communication** over an Ethernet Switch LAN.

---

## Network Topology & IP Plan

| Role | Device / OS | Static IPv4 | Subnet Mask | Default Gateway |
| :--- | :--- | :--- | :--- | :--- |
| **File Server** | Laptop 1 (**Linux**) | `192.168.1.10` | `255.255.255.0` (`/24`) | *(leave blank)* |
| **Client 1** | Laptop 2 (**Windows**) | `192.168.1.11` | `255.255.255.0` (`/24`) | *(leave blank)* |
| **Client 2** | Laptop 3 (**Windows**) | `192.168.1.12` | `255.255.255.0` (`/24`) | *(leave blank)* |

All 3 laptops connect to the **Ethernet Switch** using **Straight-Through RJ45 (T568B)** cables.

---

## Step 1: Configure the Server Laptop (Linux)

### 1A. Set Static IP (`192.168.1.10/24`)
- **GUI:** Open *Settings → Network → Wired (Ethernet) → IPv4 → Manual*:
  - Address: `192.168.1.10`
  - Netmask: `255.255.255.0`
  - Click **Apply**, then toggle the Wired connection Off and On.

### 1B. Allow Port `8000` Through Firewall (if enabled)
Check if a firewall is active, and open port `8000/tcp` if needed:
```bash
# If using UFW (Ubuntu / Debian / Mint / Arch):
sudo ufw status
sudo ufw allow 8000/tcp

# If using firewalld (Fedora / RHEL):
sudo firewall-cmd --add-port=8000/tcp
```

### 1C. Start the File Server
```bash
cd /home/nori/General/lan-file-server
node server.js
```
You should see the server listening on `http://192.168.1.10:8000`.

---

## Step 2: Configure Client 1 & Client 2 (Windows)

On each Windows client laptop:
1. Open **Control Panel → Network and Sharing Center → Change adapter settings**.
2. Right-click **Ethernet → Properties → Internet Protocol Version 4 (TCP/IPv4) → Properties**.
3. Select **Use the following IP address**:
   - **Client 1:** `192.168.1.11` | Subnet mask: `255.255.255.0`
   - **Client 2:** `192.168.1.12` | Subnet mask: `255.255.255.0`
   - Leave Default gateway & DNS blank → Click **OK**.
4. **Verify connectivity** in Command Prompt:
   ```cmd
   ping 192.168.1.10
   ```
   You should get replies (`Reply from 192.168.1.10: bytes=32 time<1ms TTL=64`).
5. Open a browser (Chrome/Edge) and visit:
   ```text
   http://192.168.1.10:8000
   ```

---

## Step 3: Live Presentation Demo Flow (60–90 Seconds)

1. **Show Physical & Logical Setup:** Point out the 3 laptops connected through the switch (Linux Server + 2 Windows Clients).
2. **Verify Layer 3 Connectivity:** Run `ping 192.168.1.10` from Client 1.
3. **Show Client Identification:** Open `http://192.168.1.10:8000` on both Windows laptops — point out **"Client IP"** shows `192.168.1.11` on Client 1 and `192.168.1.12` on Client 2, with **`Online (Synced)`**.
4. **Send File (`PUT`) + Broadcast (`SYNC`) + Confirm (`ACK`):** On Client 1, upload a sample file. Point out the 3 live log entries appearing in real time:
   - `PUT` from `192.168.1.11` (`v1`)
   - `SYNC` broadcast from `SERVER`
   - `ACK` confirmation from `192.168.1.12`
5. **Receive File (`GET`):** The file appears instantly on Client 2 — click **`GET`** to download it (`HTTP 200`).
6. **Versioning & Conflict Resolution (Optional Bonus):** Upload a file with the same filename from Client 2 to show **`v1` → `v2`** and **`Conflict resolved (Last-Write-Wins)`** in the log.
7. **Delete File (`DELETE`):** Optionally delete a test file to demonstrate `DELETE` + `SYNC` broadcast.
