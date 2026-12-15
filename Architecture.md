# Frontend
- React Native + Expo + TypeScript
- Expo Router (navigare)
- expo-secure-store (token-ul)
- expo-notifications (push)

# Backend
- Node.js + TypeScript + Express
- PostgreSQL + Prisma
- Zod (validare)
- Socket.IO (chat)
- Jest + Supertest (teste și coverage)

# Infrastructură
- Docker Compose (PostgreSQL pentru dezvoltare și pentru teste)

# Structura repo-ului

```
.env.example            variabile pentru Docker și backend (copiat în .env)
docker-compose.yml      PostgreSQL: db (dezvoltare) și db-test (teste)
backend/
  prisma/               schema.prisma și migrațiile
  prisma.config.ts      configurarea Prisma (citește ../.env)
  src/
    app.ts              aplicația Express (fără listen, folosită și de teste)
    server.ts           pornirea serverului
    config/env.ts       variabilele de mediu, validate cu Zod
    lib/prisma.ts       instanța unică de PrismaClient
    realtime/           Socket.IO: autentificarea conexiunilor și trimiterea evenimentelor către utilizatori
    errors/             AppError: erori cu mesaj pentru utilizator
    middleware/         CORS, autentificare (requireAuth), roluri (requireRole), profil complet (requireCompleteProfile), validarea corpului cererii (Zod), tratarea erorilor
    modules/<domeniu>/  câte un folder pe domeniu: rute, scheme Zod, servicii
    modules/teren/      terenuri, program și intervale indisponibile; `free-slots.ts` calculează intervalele libere (fără bază de date, cu teste unitare)
    modules/championships/  campionate: rute, controller, scheme Zod; `championship.rules.ts` decide eligibilitatea la înscriere (fără bază de date, cu teste unitare)
    modules/chat/       conversația meciului: mesaje, reguli de expirare (`chat.rules.ts`) și ștergerea periodică (`conversation-cleanup.ts`, pornită din `server.ts`)
    modules/rank/       formula rank-ului (`rank-formula.ts`, fără bază de date, cu teste unitare), aplicarea ei în tranzacția rezultatului leaderboard-ul paginat și profilul public al jucătorilor (`rank.service.ts`, `rank.routes.ts`, `rank.schemas.ts`)
    scripts/            comenzi rulate manual cu `npm run` (ex. create-admin, db:seed pentru datele demo), excluse din coverage
    generated/prisma/   clientul Prisma generat (nu se urcă pe GitHub)
  tests/
    unit/               logică pură, fără bază de date
    integration/        API-ul prin Supertest, pe db-test
mobile/
  assets/icons/        iconițe PNG proprii (negre, colorate în aplicație cu `tintColor`)
  .env.example          EXPO_PUBLIC_API_URL (opțional), EXPO_PUBLIC_API_PORT (copiat în mobile/.env)
  src/
    app/                ecranele (Expo Router: fiecare fișier e o rută)
    api/                clientul HTTP; adresa backend-ului o deduce `api-url.ts` (din `expo-constants`) dacă nu e setată în .env
    components/         componente comune (formulare, butoane, liste de opțiuni, carduri, filtre dropdown, calendar pe luni, selector de zile, bloc de dată, bară de progres, avatar)
    features/<domeniu>/ apeluri API și logică pe domenii
    lib/                utilitare fără UI: date și ore (fusul Europe/Bucharest), etichete pentru enum-uri, useResource
    theme.ts            culorile, razele colțurilor și umbra cardurilor; ecranele nu folosesc culori scrise direct
```

Convenții pentru interfața mobilă: ecranele se compun din componentele din `components/ui.tsx` și `components/form.tsx`. Acțiunea principală a unui ecran stă în `footer`-ul lui `Screen`, fixată jos. Iconițele sunt emoji, ca să nu fie nevoie de o bibliotecă de iconițe. Excepție: iconițele proprii stau ca PNG negru pe fundal transparent în `mobile/assets/icons/` și se afișează cu `Image`, colorate cu `tintColor` din `theme.ts` (ex. săgețile de rank din `features/matches/rank-gap-arrow.tsx`). Detaliile în plus ale unui element din listă apar la hover pe web și la apăsare lungă pe telefon (`onHoverIn`/`onHoverOut`/`onLongPress` din `Card` și `ListItem`); apăsarea simplă rămâne pentru navigare.

# Versiuni folosite

| Componentă | Versiune | Observații |
|---|---|---|
| Node.js | 22+ | Se folosesc `--env-file` și `process.loadEnvFile`, fără `dotenv`. |
| TypeScript | 6.x | `ts-jest` nu suportă încă TypeScript 7. |
| Express | 5.x | Erorile din handler-ele `async` ajung singure la error handler. |
| Prisma | 7.x | Folosește adaptorul `@prisma/adapter-pg` și `prisma.config.ts`. `migrate dev` nu mai regenerează clientul, de aceea după `npm run db:migrate` rulează automat `prisma generate` (scriptul `postdb:migrate`). |
| Zod | 4.x | |
| Jest | 30.x | Rulează cu `--experimental-vm-modules`, cerut de clientul Prisma 7. |
| Expo SDK | 58 | |
| Socket.IO | 4.x | `socket.io` în backend, `socket.io-client` în aplicație (și în testele backend-ului). Nu are cod nativ, deci merge în Expo Go. |

# Convenții API

- Toate rutele sunt sub `/api` (ex. `POST /api/auth/register`).
- Corpul fiecărei cereri se validează cu o schemă Zod (`validateBody`).
- Rutele protejate folosesc middleware-ul `requireAuth` și cer antetul `Authorization: Bearer <token>`. Fără sesiune validă răspund cu 401. Token-ul se obține de la `POST /api/auth/login`.
- Rutele permise doar unor roluri adaugă `requireRole(...)` după `requireAuth`. Un rol nepermis primește 403 cu codul `FORBIDDEN`. Regulile de moștenire între roluri stau într-un singur loc: `hasRole` din `modules/auth/roles.ts`.
- Rutele care modifică date adaugă `requireCompleteProfile` după `requireRole`. Fără profil complet răspund cu 403 și codul `PROFILE_INCOMPLETE`; citirile nu îl folosesc. Sesiunea (`GET /api/auth/me`, `POST /api/auth/login`) întoarce `user.name` (numele afișat sau `null`), `user.greetingName` (numele din salut) și `user.profileComplete`, calculat de `isProfileComplete` din `modules/profile/profile-completeness.ts`.
- `User.name` este numele afișat, calculat de `buildDisplayName` (`modules/profile/display-name.ts`) și salvat în aceeași tranzacție cu modificarea profilului. Răspunsurile API care arată un utilizator altora trimit doar `name`; câmpurile din care se calculează (`firstName`, `lastName`, `nickname`) se întorc doar din `/api/profile`. Codul nou nu scrie `name` direct.
- În aplicația mobilă, acțiunile trec prin `requireProfile(feature, action)` din `useProfileGate()` (`features/profile/profile-gate.tsx`). Dacă profilul nu e complet, se arată overlay-ul care trimite la profil, în loc să se ruleze acțiunea. Dacă regula se aplică se decide în aplicație după perspectiva activă (`mustCompleteProfile` din `features/auth/use-session.ts`). Ca regulă generală, ecranele decid după `activeRole`, nu după `user.role`, ca Administratorul să vadă în perspectiva unui rol exact ce vede acel rol. Pe server, Administratorul e scutit în `requireCompleteProfile`.
- În aplicația mobilă, ecranele aleg ce afișează după `activeRole` din `useAuth()`, nu după `user.role`, ca Administratorul să poată schimba perspectiva.
- În aplicația mobilă, navigarea e un singur `Stack` (Expo Router). După autentificare se ajunge la `/home`, care afișează meniul pentru `activeRole`. Ecranele care cer sesiune folosesc `useSession()` și redirecționează la `/` fără sesiune. Datele se încarcă cu `useResource` (`src/lib/`), care le reîncarcă la fiecare revenire pe ecran.
- În aplicația mobilă, orele se afișează mereu în fusul `Europe/Bucharest` (`src/lib/datetime.ts`), indiferent de fusul telefonului, ca să coincidă cu programul terenurilor din backend.
- În aplicația mobilă, token-ul stă în `expo-secure-store`; în browser (`npm run web`), în `localStorage`, doar pentru dezvoltare.
- CORS: API-ul acceptă cereri din browser doar de la originile din `CORS_ORIGINS`. Aplicația de pe telefon nu are nevoie de CORS; e folosit pentru varianta web a aplicației (`npm run web` în `mobile/`).
- Listele se paginează cu `?page=&pageSize=` (implicit 1 și 20, maxim 100; `paginationShape` din `modules/reservations/reservation.schemas.ts`) și răspund cu `{ <entități>, page, pageSize, hasMore }`.
- Filtrele unei liste se trimit ca parametri de query, validați cu Zod (`parseInput`), și se aplică în baza de date, nu în aplicație, ca lista să rămână paginată. Când un filtru nu se poate exprima în Prisma (ex. comparații între coloane și numărări), pagina de id-uri se alege cu `$queryRaw` și `Prisma.sql` (valorile ca parametri, niciodată concatenate), iar entitățile se citesc apoi cu Prisma (exemplu: `listMatches` din `modules/matches/match.service.ts`).
- Când o tranzacție blochează mai multe rânduri din același tabel (ex. conturile participanților, la aplicarea rank-ului), le blochează cu `SELECT … FOR UPDATE` în ordinea id-ului, ca două tranzacții cu rânduri comune să nu se blocheze reciproc.
- Regulile pe care Prisma nu le poate exprima (indexuri unice parțiale, constrângeri `CHECK` și `EXCLUDE`) se scriu în SQL, în migrații, cu un comentariu. Exemplu: `reservations_no_active_overlap` folosește extensia PostgreSQL `btree_gist` (inclusă în imaginea `postgres`, creată de migrație) ca două rezervări active să nu se suprapună pe același teren. Serviciile verifică aceeași regulă înainte, sub blocarea terenului, ca să dea un mesaj clar; constrângerea e plasa de siguranță.
- Timp real (Socket.IO, pe același port cu API-ul): socketul doar livrează evenimente de la server la aplicație; modificările se fac prin HTTP, cu aceleași middleware-uri și erori. Conexiunea trimite token-ul de sesiune în `auth.token` și se închide la deconectare sau la expirarea sesiunii. Fiecare conexiune intră în camera utilizatorului, iar `emitToUsers` (`realtime/realtime.ts`) trimite evenimentul, după salvarea în baza de date, către destinatarii citiți din ea. Aplicația recuperează prin HTTP ce a pierdut la fiecare reconectare (`features/chat/use-conversation.ts`). Camerele sunt în memoria procesului, deci API-ul rulează ca o singură instanță.
- Excepție de la paginarea cu `page`: mesajele (`GET /api/matches/:id/conversation/messages`) se paginează după cursor (`?before=` sau `?after=` cu id-ul unui mesaj, plus `limit`), pentru că mesajele noi ar muta paginile. Răspunsul e `{ messages, hasMore }`, în ordine cronologică.
- Erorile au mereu forma `{ "error": { "code", "message", "fields"? } }`: `code` în engleză pentru cod, `message` în română pentru utilizator, `fields` cu erorile pe fiecare câmp.
