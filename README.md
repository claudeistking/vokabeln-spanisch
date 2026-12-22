# Vokabeln Spanisch

Karteikarten-App für den Browser. `docs/` ist die komplette Seite. Die Vokabeln darin sind verschlüsselt und öffnen sich mit dem Passwort.

## Vokabeln ändern

1. `VOKABEL_PASSWORT=... node werkzeug/build.mjs auspacken` legt die Klartextdateien in `quelle/` ab. Der Ordner wird nicht hochgeladen.
2. Zeilen `spanisch | deutsch` in `quelle/*.txt` bearbeiten.
3. `VOKABEL_PASSWORT=... node werkzeug/build.mjs` baut die Seite neu.

`quelle/ids.json` verbindet jede Karte mit dem gespeicherten Fortschritt und den Backup-Codes. Nicht löschen.

Schrift: Figtree, SIL Open Font License (`docs/schrift-lizenz.txt`).
