# Message to the chapter lead: the completion of the second Instaward

For the builder to send once the steps below are done. The message submits the evidence of completion (SOW section 6, [`docs/instaward-2/sow.md`](../instaward-2/sow.md)) for the chapter lead's verification checklist (SOW 6.2). Send one of the two versions below, in the language you use with the chapter lead, from your usual channel.

**Fill every `<pending: ...>` slot before sending.** If a slot cannot be filled, its evidence is not ready. Say so in the paragraph "What is not done", with the reason, rather than send a gap. The first Instaward's message is [`chapter-lead-message.md`](chapter-lead-message.md).

**After the reply:**

- Keep the reply itself off the repository, because it names a person.
- Tell the agent the date. The agent then records `acknowledged in writing on <date>; the reply is held off-repository` in the evidence package ([`evidence/instaward-2/README.md`](../../evidence/instaward-2/README.md)), as the first package did.

## Before sending

1. **No slot left in the evidence package, or each one explained.**
   - `grep -n '<pending:' evidence/instaward-2/README.md evidence/pilot/*.md` lists none.
   - Any slot that is left is named in "What is not done".
2. **The branch is in the public repository.** It is merged into `main` (a pull request with CI green), and the hosted page has redeployed with the execute path.
3. **0.2.0 is on npm with its provenance** ([release runbook](release-0.2.0.md)), and the repository is tagged `v0.2.0`.
4. **The wallet-close video is uploaded** to the same YouTube channel as the first video and linked in the evidence package ([recording runbook](wallet-close-recording.md)).
5. **The full notes of the conversations are with the chapter lead:** they are in the Customer Development Plan the builder submitted, and never in the repository.
6. **Every link of the message works:** open each one in a fresh browser session, with no login.
7. **The next step of SOW section 7 is decided** and written into the message.
8. **The date:** send before the testnet reset of 2026-12-16 if you can, so that the explorer links still open. Horizon's records are committed either way.

## English

> Subject: Dustin (second Instaward): the evidence of completion
>
> Hello,
>
> The work of the second Dustin Instaward is delivered, and the evidence is ready for your checklist (SOW section 6.2). Two parts of Deliverable 3 were not done; they are named below. Everything is public and opens in a browser without any tooling. The repository is tagged `v0.2.0`.
>
> - Repository: <https://github.com/mkaya13/dustin>
> - The npm package 0.2.0, with its provenance: <https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.2.0>
> - The evidence package, mapped row by row to the SOW (6.1, 6.2 and the tracker): <https://github.com/mkaya13/dustin/blob/main/evidence/instaward-2/README.md>
> - The 60-second video of a close from the browser, signed in a wallet: `<pending: the YouTube link of the wallet-close video>`
>
> **The three deliverables of SOW 6.1:**
>
> 1. **Deliverable 1, wallet signing.**
>    - A messy testnet account closed from the hosted page. Each transaction was signed in a browser wallet, and a sponsor paid every fee: `<pending: the link to the wallet close's summary>`.
>    - The closed account on the explorer: `<pending: the explorer link of the closed account>`.
>    - The page itself: <https://dustin-pebk.onrender.com/>.
>    - For any other signer, the command line can also export the unsigned transactions: <https://github.com/mkaya13/dustin/blob/main/README.md#sign-and-pay-elsewhere-a-sponsor-server-and-a-signing-bundle>.
> 2. **Deliverable 2, sponsor limits and 0.2.0.**
>    - The sponsor's rules on one page, readable without code: <https://github.com/mkaya13/dustin/blob/main/docs/sponsor-policy.md>.
>    - The tests in CI, with one test-matrix row per guard: `<pending: the CI run link>`. The screenshots and logs: <https://github.com/mkaya13/dustin/tree/main/evidence/tests>.
>    - The npm page of 0.2.0 with its provenance: the link above.
> 3. **Deliverable 3, pilot and customer discovery.**
>    - Five conversations about Dustin, held in 2026-11 and summarised without names: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/call-notes.md>. The full notes are in the Customer Development Plan you already have.
>    - The pilot kit (one command builds a messy account; a guide for running your own sponsor): <https://github.com/mkaya13/dustin/blob/main/docs/pilot/README.md>. My own run of the guide from the packed 0.2.0, with a new sponsor key: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/README.md#the-builders-rehearsal-of-the-pilot-guide>.
>    - Two recorded sessions with a developer outside the project (unlisted): <https://www.youtube.com/watch?v=EGI8OUPBH54> and <https://www.youtube.com/watch?v=Mk0G7WOKiAY>. Both show 0.1.0 and the plan-only page.
>    - What this round taught us: <https://github.com/mkaya13/dustin/blob/main/docs/customer-development-plan.md#what-this-round-taught-us-week-4>.
>
> **What is not done, or differs from the SOW:**
>
> - **The pilot did not run.** No developer outside the project has closed an account with their own sponsor key, and there is no pilot feedback. The work on this Instaward started on 2026-12-05, which left no time to recruit one before the testnet reset. The kit is ready, and I ran it myself as a rehearsal; that run is mine and is not counted as a pilot.
> - **The five conversations were not the calls the SOW planned.** They were with individuals, not with teams of the four segments, and they were held before the fixed question list was written. No team of the candidate list was called.
> - **The sponsor signs and the closing side submits** (the SOW says the sponsor "wraps it in a fee bump and submits it"). The fee bump exists only with the sponsor's signature and the sponsor pays it; the reason is decision I2-03 of <https://github.com/mkaya13/dustin/blob/main/docs/instaward-2/README.md#decisions>.
> - `<pending: anything else that is not done on the day you send this, for example the video, or delete this line>`
>
> **Next step (SOW section 7):** `<pending: the next step>`
>
> The testnet is scheduled to reset on 2026-12-16. Every transaction above is also committed in the repository as Horizon's own record, so the evidence stays checkable after the reset.
>
> Thank you,
> Mert Kaya (GitHub: mkaya13)

## Türkçe

> Konu: Dustin (ikinci Instaward): tamamlama kanıtları
>
> Merhaba,
>
> Dustin'in ikinci Instaward işi teslim edildi ve kanıtlar kontrol listeniz (SOW bölüm 6.2) için hazır. Teslimat 3'ün iki parçası yapılmadı; aşağıda yazıyor. Her şey herkese açık ve hiçbir araç gerekmeden tarayıcıda açılıyor. Depo `v0.2.0` etiketiyle işaretli.
>
> - Depo: <https://github.com/mkaya13/dustin>
> - Kaynağı doğrulanabilir (provenance) 0.2.0 npm paketi: <https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.2.0>
> - SOW'a satır satır eşlenmiş kanıt paketi (6.1, 6.2 ve takip tablosu): <https://github.com/mkaya13/dustin/blob/main/evidence/instaward-2/README.md>
> - Tarayıcıdan, cüzdanla imzalanarak yapılan bir kapanışın 60 saniyelik videosu: `<pending: the YouTube link of the wallet-close video>`
>
> **SOW 6.1'in üç teslimatı:**
>
> 1. **Teslimat 1, cüzdanla imzalama.**
>    - Barındırılan sayfadan kapatılan dağınık bir testnet hesabı. Her işlem bir tarayıcı cüzdanında imzalandı ve her ücreti bir sponsor ödedi: `<pending: the link to the wallet close's summary>`.
>    - Kapatılan hesap explorer'da: `<pending: the explorer link of the closed account>`.
>    - Sayfanın kendisi: <https://dustin-pebk.onrender.com/>.
>    - Başka imzalayıcılar için komut satırı, imzasız işlemleri dışa da aktarabiliyor: <https://github.com/mkaya13/dustin/blob/main/README.md#sign-and-pay-elsewhere-a-sponsor-server-and-a-signing-bundle>.
> 2. **Teslimat 2, sponsor limitleri ve 0.2.0.**
>    - Sponsorun kuralları, kod okumadan anlaşılabilen tek bir sayfada: <https://github.com/mkaya13/dustin/blob/main/docs/sponsor-policy.md>.
>    - CI'daki testler, her koruma (guard) için test matrisinde bir satırla: `<pending: the CI run link>`. Ekran görüntüleri ve kayıtlar: <https://github.com/mkaya13/dustin/tree/main/evidence/tests>.
>    - 0.2.0'ın provenance bilgisini gösteren npm sayfası: yukarıdaki link.
> 3. **Teslimat 3, pilot ve müşteri keşfi.**
>    - Dustin hakkında Kasım 2026'da yapılan beş görüşme, isimsiz olarak özetlendi: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/call-notes.md>. Tam notlar, elinizdeki Customer Development Plan'da.
>    - Pilot kiti (tek komut dağınık bir hesap kuruyor; kendi sponsorunu çalıştırma rehberi): <https://github.com/mkaya13/dustin/blob/main/docs/pilot/README.md>. Rehberi paketlenmiş 0.2.0 ile ve yeni bir sponsor anahtarıyla kendim çalıştırdım: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/README.md#the-builders-rehearsal-of-the-pilot-guide>.
>    - Proje dışından bir geliştiriciyle kaydedilmiş iki oturum (liste dışı): <https://www.youtube.com/watch?v=EGI8OUPBH54> ve <https://www.youtube.com/watch?v=Mk0G7WOKiAY>. İkisi de 0.1.0'ı ve yalnızca plan yapan sayfayı gösteriyor.
>    - Bu turdan öğrendiklerimiz: <https://github.com/mkaya13/dustin/blob/main/docs/customer-development-plan.md#what-this-round-taught-us-week-4>.
>
> **Yapılmayan ya da SOW'dan farklı olan:**
>
> - **Pilot yapılmadı.** Proje dışından hiçbir geliştirici kendi sponsor anahtarıyla hesap kapatmadı ve pilot geri bildirimi yok. Bu Instaward'ın işi 2026-12-05'te başladı; testnet sıfırlanmadan önce bir pilot geliştirici bulmaya zaman kalmadı. Kit hazır ve prova olarak kendim çalıştırdım; o çalıştırma bana ait ve pilot sayılmıyor.
> - **Beş görüşme, SOW'da planlanan görüşmeler değildi.** Dört segmentteki ekiplerle değil, bireylerle yapıldı ve sabit soru listesi yazılmadan önceydi. Aday listesindeki hiçbir ekiple görüşülmedi.
> - **Sponsor imzalıyor, gönderimi kapatan taraf yapıyor** (SOW'da sponsor "fee bump ile sarar ve gönderir" yazıyor). Fee bump yalnızca sponsorun imzasıyla var oluyor ve ücreti sponsor ödüyor; gerekçesi <https://github.com/mkaya13/dustin/blob/main/docs/instaward-2/README.md#decisions> içindeki I2-03 kararı.
> - `<pending: anything else that is not done on the day you send this, for example the video, or delete this line>`
>
> **Sonraki adım (SOW bölüm 7):** `<pending: the next step>`
>
> Testnet'in 2026-12-16'da sıfırlanması planlı. Yukarıdaki her işlem, Horizon'un kendi kaydı olarak depoya da işlendi; dolayısıyla kanıtlar sıfırlamadan sonra da kontrol edilebilir.
>
> Teşekkürler,
> Mert Kaya (GitHub: mkaya13)
