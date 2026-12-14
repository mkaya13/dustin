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
> The work of the second Dustin Instaward is delivered, and the evidence is ready for your checklist (SOW section 6.2). One part of Deliverable 3 was not done, the calls with teams; it is named below. Everything is public and opens in a browser without any tooling. The repository is tagged `v0.2.0`.
>
> - Repository: <https://github.com/mkaya13/dustin>
> - The npm package 0.2.0, with its provenance: <https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.2.0>
> - The evidence package, mapped row by row to the SOW (6.1, 6.2 and the tracker): <https://github.com/mkaya13/dustin/blob/main/evidence/instaward-2/README.md>
> - The 60-second video of a close from the browser, signed in a wallet: `<pending: the YouTube link of the wallet-close video>`
>
> **The three deliverables of SOW 6.1:**
>
> 1. **Deliverable 1, wallet signing.**
>    - A messy testnet account closed from the hosted page. Each of its three transactions was signed in the Varial wallet, and a sponsor paid every fee (1,500 stroops in all; the account paid nothing): <https://github.com/mkaya13/dustin/blob/main/evidence/runs/20261210T193210Z-e6-wallet-close/summary.md>.
>    - The closed account on the explorer ("Account (deleted)"): <https://stellar.expert/explorer/testnet/account/GAHZ7LAVXD7FHBL3PCZQQHBPVSJBXLQTBVLPLR3PR2WQ5ZP75LOE5JMA>.
>    - The page itself: <https://dustin-pebk.onrender.com/>.
>    - For any other signer, the command line can also export the unsigned transactions: <https://github.com/mkaya13/dustin/blob/main/README.md#sign-and-pay-elsewhere-a-sponsor-server-and-a-signing-bundle>.
>    - A finding: for an account with no spendable XLM, Varial 5.53.1 warns "INSUFFICIENT FUNDS FOR FEE" before its signing window. After "Got it", the window shows a fee of 0 XLM, which the sponsor pays. The pilot guide now says so.
> 2. **Deliverable 2, sponsor limits and 0.2.0.**
>    - The sponsor's rules on one page, readable without code: <https://github.com/mkaya13/dustin/blob/main/docs/sponsor-policy.md>.
>    - The tests in CI, with one test-matrix row per guard: <https://github.com/mkaya13/dustin/actions/runs/49299180061>. The screenshots and logs: <https://github.com/mkaya13/dustin/tree/main/evidence/tests>.
>    - The npm page of 0.2.0 with its provenance: the link above.
> 3. **Deliverable 3, pilot and customer discovery.**
>    - **The pilot.** On 2026-12-10, a developer outside the project closed 10 messy testnet accounts from the pilot guide, on the command line, with their own sponsor key. All 30 transactions name their sponsor as the fee account (15,000 stroops in all), and the sponsor refused nothing: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/README.md#the-pilots-closes>.
>    - **The pilot's feedback**, summarised with their consent: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/feedback-log.md>. They found the npm installation the hardest step, asked for a simple front end beside the npm package, and found the project hard to explain. The three faults they met in the guide are fixed.
>    - Five conversations about Dustin, held in 2026-11 and summarised without names: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/call-notes.md>. The full notes are in the Customer Development Plan you already have.
>    - The pilot kit (one command builds a messy account; a guide for running your own sponsor): <https://github.com/mkaya13/dustin/blob/main/docs/pilot/README.md>.
>    - Two recorded sessions with a developer outside the project (unlisted): <https://www.youtube.com/watch?v=EGI8OUPBH54> and <https://www.youtube.com/watch?v=Mk0G7WOKiAY>. Both show 0.1.0 and the plan-only page. The developer in them confirmed their consent to you directly.
>    - What this round taught us: <https://github.com/mkaya13/dustin/blob/main/docs/customer-development-plan.md#what-this-round-taught-us-week-4>.
>
> **What is not done, or differs from the SOW:**
>
> - **The calls with teams were not held.** The ten candidate teams were invited on 10 December 2026 through their public contact channels, and none has replied so far. So the five conversations are not the calls the SOW planned: they were with individuals, not with teams of the four segments, and they were held before the fixed question list was written. The invitations stay open, and a call with a team that replies is part of the next step.
> - **The sponsor signs and the closing side submits** (the SOW says the sponsor "wraps it in a fee bump and submits it"). The fee bump exists only with the sponsor's signature and the sponsor pays it; the reason is decision I2-03 of <https://github.com/mkaya13/dustin/blob/main/docs/instaward-2/README.md#decisions>.
> - **The wallet-close video is not a screen recording of a person.** A script (Playwright) drove Chromium with the real Varial 5.53.1 extension, and the video is cut from that run's screenshots; it says so at its start and its end. The transactions are real, on the testnet, and linked above.
>
> **Next step (SOW section 7):** Hold the planned round: calls on the fixed questions with the invited teams that reply, and a wider pilot, with the page and a wallet and with more developers (after the testnet reset, a pilot starts from new accounts, which one command builds). A batch mode is the most concrete request not yet met; it will be built if an organiser or an operator confirms it. Mainnet stays behind its readiness gate, and no hosted relay is built before someone asks for one.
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
> Dustin'in ikinci Instaward işi teslim edildi ve kanıtlar kontrol listeniz (SOW bölüm 6.2) için hazır. Teslimat 3'ün bir parçası, ekiplerle görüşmeler, yapılamadı; aşağıda yazıyor. Her şey herkese açık ve hiçbir araç gerekmeden tarayıcıda açılıyor. Depo `v0.2.0` etiketiyle işaretli.
>
> - Depo: <https://github.com/mkaya13/dustin>
> - Kaynağı doğrulanabilir (provenance) 0.2.0 npm paketi: <https://www.npmjs.com/package/@mkaya13/stellar-dustin/v/0.2.0>
> - SOW'a satır satır eşlenmiş kanıt paketi (6.1, 6.2 ve takip tablosu): <https://github.com/mkaya13/dustin/blob/main/evidence/instaward-2/README.md>
> - Tarayıcıdan, cüzdanla imzalanarak yapılan bir kapanışın 60 saniyelik videosu: `<pending: the YouTube link of the wallet-close video>`
>
> **SOW 6.1'in üç teslimatı:**
>
> 1. **Teslimat 1, cüzdanla imzalama.**
>    - Barındırılan sayfadan kapatılan dağınık bir testnet hesabı. Üç işlemin her biri Varial cüzdanında imzalandı ve her ücreti bir sponsor ödedi (toplam 1.500 stroop; hesap hiçbir ücret ödemedi): <https://github.com/mkaya13/dustin/blob/main/evidence/runs/20261210T193210Z-e6-wallet-close/summary.md>.
>    - Kapatılan hesap explorer'da ("Account (deleted)"): <https://stellar.expert/explorer/testnet/account/GAHZ7LAVXD7FHBL3PCZQQHBPVSJBXLQTBVLPLR3PR2WQ5ZP75LOE5JMA>.
>    - Sayfanın kendisi: <https://dustin-pebk.onrender.com/>.
>    - Başka imzalayıcılar için komut satırı, imzasız işlemleri dışa da aktarabiliyor: <https://github.com/mkaya13/dustin/blob/main/README.md#sign-and-pay-elsewhere-a-sponsor-server-and-a-signing-bundle>.
>    - Bir bulgu: harcanabilir XLM'i olmayan bir hesapta Varial 5.53.1, imza penceresinden önce "INSUFFICIENT FUNDS FOR FEE" uyarısı gösteriyor; "Got it" denince açılan pencerede ücret 0 XLM görünüyor ve ücreti sponsor ödüyor. Pilot rehberi artık bunu anlatıyor.
> 2. **Teslimat 2, sponsor limitleri ve 0.2.0.**
>    - Sponsorun kuralları, kod okumadan anlaşılabilen tek bir sayfada: <https://github.com/mkaya13/dustin/blob/main/docs/sponsor-policy.md>.
>    - CI'daki testler, her koruma (guard) için test matrisinde bir satırla: <https://github.com/mkaya13/dustin/actions/runs/49299180061>. Ekran görüntüleri ve kayıtlar: <https://github.com/mkaya13/dustin/tree/main/evidence/tests>.
>    - 0.2.0'ın provenance bilgisini gösteren npm sayfası: yukarıdaki link.
> 3. **Teslimat 3, pilot ve müşteri keşfi.**
>    - **Pilot.** 10 Aralık 2026'da proje dışından bir geliştirici, pilot rehberini izleyerek komut satırından ve kendi sponsor anahtarıyla 10 dağınık testnet hesabını kapattı. 30 işlemin hepsinde ücret hesabı (fee account) kendi sponsoru (toplam 15.000 stroop) ve sponsor hiçbir isteği reddetmedi: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/README.md#the-pilots-closes>.
>    - **Pilotun geri bildirimi**, onayıyla özetlendi: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/feedback-log.md>. En zor adım olarak npm kurulumunu söyledi, npm paketinin yanında basit bir ön yüz istedi ve projeyi anlatmanın zor olduğunu belirtti. Rehberde karşılaştığı üç hata düzeltildi.
>    - Dustin hakkında Kasım 2026'da yapılan beş görüşme, isimsiz olarak özetlendi: <https://github.com/mkaya13/dustin/blob/main/evidence/pilot/call-notes.md>. Tam notlar, elinizdeki Customer Development Plan'da.
>    - Pilot kiti (tek komut dağınık bir hesap kuruyor; kendi sponsorunu çalıştırma rehberi): <https://github.com/mkaya13/dustin/blob/main/docs/pilot/README.md>.
>    - Proje dışından bir geliştiriciyle kaydedilmiş iki oturum (liste dışı): <https://www.youtube.com/watch?v=EGI8OUPBH54> ve <https://www.youtube.com/watch?v=Mk0G7WOKiAY>. İkisi de 0.1.0'ı ve yalnızca plan yapan sayfayı gösteriyor. Videolardaki geliştirici, paylaşılmalarına onay verdiğini size doğrudan iletti.
>    - Bu turdan öğrendiklerimiz: <https://github.com/mkaya13/dustin/blob/main/docs/customer-development-plan.md#what-this-round-taught-us-week-4>.
>
> **Yapılmayan ya da SOW'dan farklı olan:**
>
> - **Ekip görüşmeleri yapılamadı.** Aday listesindeki on ekibe 10 Aralık 2026 tarihinde açık iletişim kanallarından davet gönderildi; bugüne kadar hiçbiri dönmedi. Beş görüşme bu yüzden SOW'da planlanan görüşmeler değil: dört segmentteki ekiplerle değil bireylerle yapıldı ve sabit soru listesi yazılmadan önceydi. Davetler açık; dönen ekiple görüşme bir sonraki adımda yapılacak.
> - **Sponsor imzalıyor, gönderimi kapatan taraf yapıyor** (SOW'da sponsor "fee bump ile sarar ve gönderir" yazıyor). Fee bump yalnızca sponsorun imzasıyla var oluyor ve ücreti sponsor ödüyor; gerekçesi <https://github.com/mkaya13/dustin/blob/main/docs/instaward-2/README.md#decisions> içindeki I2-03 kararı.
> - **Cüzdanla kapanış videosu bir kişinin ekran kaydı değil.** Bir betik (Playwright), gerçek Varial 5.53.1 eklentisi yüklü Chromium'u sürdü; video o çalıştırmanın ekran görüntülerinden kurgulandı ve bu, videonun başında ve sonunda yazıyor. İşlemler testnet'te gerçek ve yukarıdaki linklerde.
>
> **Sonraki adım (SOW bölüm 7):** Planlanan turu yapmak: davet edilen ekiplerden dönenlerle sabit sorularla görüşmek ve pilotu cüzdanla sayfa yoluna ve daha fazla geliştiriciye genişletmek (testnet sıfırlamasından sonra pilot, tek komutla kurulan yeni hesaplarla başlar). Toplu kapatma (batch mode) karşılanmamış en somut istek; bir organizatör ya da operatör onaylarsa yapılacak. Mainnet, hazırlık kapısının (readiness gate) arkasında kalıyor; barındırılan bir relay ise biri istemeden yapılmayacak.
>
> Testnet'in 2026-12-16'da sıfırlanması planlı. Yukarıdaki her işlem, Horizon'un kendi kaydı olarak depoya da işlendi; dolayısıyla kanıtlar sıfırlamadan sonra da kontrol edilebilir.
>
> Teşekkürler,
> Mert Kaya (GitHub: mkaya13)
