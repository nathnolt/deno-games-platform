# On a VPS

For Ubuntu or Debian (anything with systemd). The platform keeps running after you log out, starts at boot, and restarts by itself.

## Install

Upload the folder to `/opt/games-platform` first. Then, from that folder:

```sh
sudo cp "$(which deno)" /usr/local/bin/deno
sudo useradd --system --no-create-home games
sudo chmod -R a+rX /opt/games-platform
sudo cp deploy/games-platform.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now games-platform
systemctl status games-platform
```

The first start downloads one package (planck, for Balance), so it needs internet access then.

## Or with pm2

If the server already uses pm2, skip the systemd steps above (never use both: they would fight over the port). In this folder:

```sh
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup     # once per server: prints a command to run, so that pm2 itself starts at boot
```

Log: `pm2 logs games-platform`. After uploading a new version: `pm2 restart games-platform`.
Keep it at one instance in fork mode. Cluster mode is for Node only, and parties live in the memory of one process.

## Everyday commands (systemd)

| | |
|---|---|
| is it running? | `systemctl status games-platform` |
| follow the log | `journalctl -u games-platform -f` |
| after uploading a new version | `sudo systemctl restart games-platform` |
| stop it | `sudo systemctl stop games-platform` |

A restart ends the parties and matches that are being played: they live in memory.

## https

Use it: phones only share their movement (swinging in Monkey Bowling) and only keep their screen on during a game on https pages. With a domain that points at the server, install
[Caddy](https://caddyserver.com/docs/install), put `deploy/Caddyfile` in `/etc/caddy/Caddyfile` with your own domain in it, and
`sudo systemctl reload caddy`. Open ports 80 and 443 in the firewall; 9001 can then stay closed to the outside.

## When something goes wrong

- An error in a game stops that match after about a second. Its players go back to the list; everybody else plays on. The log says what happened.
- Anything that slips through that is written to the log as `Unexpected error`, and the server keeps running.
- If the program stops all the same, systemd starts it again after 2 seconds, and open pages reconnect.
- Run one copy only. Two copies do not know each other's parties.
