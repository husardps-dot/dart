# Dart Social – licznik punktów do darta

**Aplikacja:** https://husardps-dot.github.io/dart/dart/

(Adres https://husardps-dot.github.io/dart/ też działa – przekierowuje do aplikacji.)

Aplikacja webowa do liczenia punktów w darta, z rankingiem, statystykami graczy i trybem pracy bez internetu.
Na tablecie i telefonie można ją zainstalować jak zwykłą aplikację: otwórz adres w Chrome → menu **⋮** → **Zainstaluj aplikację**
(na iPadzie / iPhonie w Safari: **Udostępnij** → **Do ekranu początkowego**).

## Co jest w repozytorium

| Ścieżka | Co to jest |
| --- | --- |
| `dart/` | **Aplikacja** – to, co widać pod adresem powyżej |
| `dart/index.html`, `dart/app.js`, `dart/style.css` | wygląd i działanie aplikacji |
| `dart/sw.js` | praca bez internetu i automatyczne aktualizacje |
| `dart/manifest.webmanifest`, `dart/icons/` | nazwa i ikony do instalacji na urządzeniu |
| `dart/fonts/` | czcionka Space Grotesk (wbudowana, działa offline) |
| `index.html` | przekierowanie z adresu projektu do aplikacji |
| `dart-tablet/` | przekierowanie ze starej, usuniętej kopii – nie wgrywaj tu plików |

## Gdzie są dane

Statystyki, ranking i turnieje zapisują się **na urządzeniu** (w bazie przeglądarki), a nie na GitHubie.
Każde urządzenie ma swoje dane. Kopię zapasową zrobisz w aplikacji: **Ranking → Eksport danych → Zapisz kopię do pliku**,
a wczytasz ją tam samo przyciskiem **Wczytaj kopię z pliku**.

## Jak zaktualizować aplikację

1. Wejdź w folder **`dart`** w repozytorium.
2. **Add file → Upload files** i wgraj nowe pliki (zwykle `index.html`, `app.js`, `style.css`, `sw.js`), podmieniając stare.
3. Po 1–2 minutach nowa wersja jest pod adresem aplikacji. Urządzenie pobierze ją samo przy następnym otwarciu z internetem.

Pliki wgrywaj zawsze do `dart/` – nie do głównego katalogu ani do `dart-tablet/`.
