# Równo

Prosta aplikacja webowa na telefon i komputer: cotygodniowa waga, trend i plan dnia (posiłki, sen, ruch). Bez serwera i bez reklam.

- Dane są na urządzeniu i, jeśli włączysz synchronizację, w Twoim własnym Arkuszu Google. W tym repozytorium jest tylko kod.
- Uruchomienie krok po kroku: [INSTRUKCJA.md](INSTRUKCJA.md)
- Podgląd z przykładowymi danymi: dopisz `?demo` do adresu aplikacji.

Testy: `npm test` oraz `NODE_PATH=$(npm root -g) node tests/e2e.cjs <katalog na zrzuty>` (wymaga Playwright). Po zmianie plików podnieś `VERSION` w `sw.js`.
