## What's new

**Editor**
- New export formats for a whole project: OPC export (`.esf`), JSON-LD (`.jsonld`) and Turtle (`.ttl`). "Export" on the project tile now lets you choose the format.
- KNX Cloud: if a tunnel is in use or its password is wrong, the editor tries the next tunnel in the project. The message names the users whose tunnels are in use.
- Properties panel and project details: saving no longer interrupts you while you are typing or have a list open.
- Split view: changing column widths in one pane no longer shifts the columns in the other.
- Trees: after dropping an item, a node no longer expands by itself.

**Device Manager**
- The catalog only shows applications and devices that have a release (pre-releases count). Favorites and imports always stay visible.
- New device tiles: the drawn icon shows whether the device has a network or KNX connection. Devices in bootloader mode are marked "BOOT".
- Devices with the address 15.15.255 can be pinged as long as only one known device has it.
- "Found" only shows the physical address that the device itself reports.
- Firmware table: the tooltip of the device ID shows the device name.

**Editor and Device Manager**
- KNX IP Secure: the program asks the interface which tunnels are free and uses the first one it has credentials for. If that fails, it tries the next one. Messages name the tunnel or user in use and any free tunnels without known credentials.

**All tools**
- Internet access, e.g. to the online catalog: connection attempts now have more time, which helps on connections with high latency.
- Tooltips no longer appear twice and also work while a comment field is open.

## Neu in dieser Version

**Editor**
- Neue Exportformate für das ganze Projekt: OPC Export (`.esf`), JSON-LD (`.jsonld`) und Turtle (`.ttl`). „Exportieren“ an der Projektkachel bietet jetzt die Wahl des Formats.
- KNX Cloud: Ist ein Tunnel belegt oder sein Passwort falsch, versucht der Editor den nächsten Tunnel des Projekts. Die Meldung nennt die Benutzer der belegten Tunnel.
- Eigenschaften und Projektdetails: Das Speichern unterbricht nicht mehr, während du tippst oder eine Liste offen ist.
- Geteilte Ansicht: Geänderte Spaltenbreiten in einem Bereich verschieben nicht mehr die Spalten im anderen.
- Bäume: Nach dem Ablegen eines Elements klappt ein Knoten nicht mehr von selbst auf.

**Gerätemanager**
- Der Katalog zeigt nur noch Applikationen und Geräte, für die es ein Release gibt (Vorabversionen zählen mit). Favoriten und Importe bleiben immer sichtbar.
- Neue Gerätekacheln: Das gezeichnete Icon zeigt, ob das Gerät einen Netzwerk- oder KNX-Anschluss hat. Geräte im Bootloader tragen das Kennzeichen „BOOT“.
- Geräte mit der Adresse 15.15.255 lassen sich anpingen, solange nur ein bekanntes Gerät sie hat.
- „Gefunden“ zeigt nur noch die Physikalische Adresse, die das Gerät selbst meldet.
- Firmware-Tabelle: Der Tooltip der Geräte-ID nennt den Gerätenamen.

**Editor und Gerätemanager**
- KNX IP Secure: Das Programm fragt die Schnittstelle, welche Tunnel frei sind, und nimmt den ersten mit bekanntem Zugang. Klappt das nicht, versucht es den nächsten. Meldungen nennen den belegten Tunnel oder Benutzer und freie Tunnel ohne bekannten Zugang.

**Alle Werkzeuge**
- Zugriffe auf das Internet, z. B. auf den Online-Katalog: Verbindungsversuche haben jetzt mehr Zeit, das hilft bei Verbindungen mit hoher Latenz.
- Tooltips erscheinen nicht mehr doppelt und funktionieren auch bei offenem Kommentarfeld.
