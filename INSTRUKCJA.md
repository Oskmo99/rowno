# Równo: uruchomienie

Potrzebujesz komputera, konta GitHub i konta Google. Nazwy przycisków mogą się nieco różnić.
Najpierw możesz otworzyć `podglad.html` podwójnym kliknięciem. To aplikacja z przykładowymi danymi.

## 1. Strona na GitHub Pages

1. Na github.com utwórz nowe repozytorium, np. `rowno`, typu **Public**.
2. Wybierz **uploading an existing file** i przeciągnij **zawartość** folderu `strona` z paczki (razem z folderem `icons`). Zatwierdź.
3. **Settings → Pages**: źródło *Deploy from a branch*, gałąź `main`, folder `/ (root)`, **Save**.
4. Po kilku minutach aplikacja działa pod `https://TWOJ-LOGIN.github.io/rowno/`.

W repozytorium jest tylko kod. Nie wrzucaj tam kopii danych, klucza ani kodu połączenia.

## 2. Arkusz Google

1. Utwórz pusty arkusz na sheets.new i nazwij go np. „Równo”.
2. **Rozszerzenia → Apps Script**. Usuń przykładowy kod, wklej całą zawartość `apps-script/Kod.gs` i zapisz.
3. Wybierz u góry funkcję **przygotuj** i kliknij **Uruchom**. Google poprosi o zgodę i ostrzeże, że aplikacja jest niezweryfikowana, bo to Twój prywatny skrypt: *Zaawansowane → Otwórz*.
4. Skopiuj **klucz** z dziennika wykonania.
5. **Wdróż → Nowe wdrożenie → Aplikacja internetowa**. *Wykonaj jako:* **Ja**. *Kto ma dostęp:* **Każdy**. Skopiuj adres kończący się na `/exec`.

„Każdy” oznacza, że adres odpowiada bez logowania do Google. Bez klucza skrypt niczego nie odczyta ani nie zapisze. Samego arkusza nie udostępniaj.

## 3. iPhone

1. Otwórz adres strony w Safari, potem **Udostępnij → Do ekranu początkowego**.
2. Otwórz aplikację **z ikony** i wpisz wagę oraz cel. Safari i ikona mają osobne dane.
3. **Ustawienia → Synchronizacja → Mam adres i klucz**: wklej adres `/exec` i klucz, **Połącz**.
4. **Kopiuj kod dla drugiego urządzenia** i prześlij go sobie bezpiecznie, np. przez notatkę na iCloud.

## 4. Windows

1. Otwórz ten sam adres w Edge lub Chrome i wybierz **Zainstaluj aplikację** (ikona w pasku adresu).
2. Na ekranie startowym: **Mam już dane na innym urządzeniu**, wklej kod i **Połącz**.

## 5. Kroki z Apple Watch (opcjonalnie)

W aplikacji Skróty utwórz skrót:

1. **Data**: bieżąca. Potem **Dostosuj datę**: odejmij 1 dzień.
2. **Formatuj datę**: własny format `yyyy-MM-dd`.
3. **Znajdź próbki zdrowia**: Kroki, data początkowa to *wczoraj*, grupuj według: **Dzień**.
4. **Oblicz statystyki**: Suma.
5. **Pobierz zawartość adresu URL**: adres `/exec`, metoda **POST**, treść **JSON**:
   - `key` (tekst): Twój klucz
   - `health` (słownik): `date` = sformatowana data, `steps` = wynik sumy

Uruchom go raz ręcznie. Odpowiedź powinna brzmieć `{"ok":true}`, a liczba kroków zgadzać się z aplikacją Zdrowie. Jeśli jest wyraźnie za duża, kroki z zegarka i telefonu się dublują: dodaj filtr *Źródło = Apple Watch*.
Potem **Automatyzacja → Pora dnia**, codziennie, *Uruchom natychmiast*, o porze, gdy telefon jest odblokowany.

## 6. Przypomnienia

1. W „Równo”: **Ustawienia → Przypomnienia → Dodaj przypomnienie**.
2. Na każdym urządzeniu osobno: **Włącz powiadomienia tutaj**, a potem **Wyślij próbne**. Na iPhonie działa to tylko w aplikacji otwartej z ikony.

Skrypt sprawdza plan co 5 minut, więc przypomnienie może przyjść do kilku minut później. To nie zastępuje budzika, np. do wstawania albo leków.

## Warto wiedzieć

- **Karty „Dane” w arkuszu nie edytuj.** „Pomiary” to podgląd nadpisywany przez aplikację. Poprawki rób w aplikacji.
- **Klucz wyciekł?** Uruchom w skrypcie `nowyKlucz` i połącz urządzenia ponownie. Zaktualizuj też skrót.
- **Aktualizacja strony:** podmień pliki i zmień numer `VERSION` w `sw.js`. **Aktualizacja skryptu:** podmień kod, uruchom **przygotuj**, potem *Wdróż → Zarządzaj wdrożeniami → ołówek → Nowa wersja → Wdróż*, wtedy adres zostaje ten sam.
- Aplikacja nie jest wyrobem medycznym i nie zastępuje lekarza.
