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
5. **The full notes of the discovery calls are with the chapter lead.** They go directly, separately from this message, and never through the repository ([call procedure](../discovery/README.md#the-call-procedure)).
6. **Every link of the message works:** open each one in a fresh browser session, with no login.
7. **The next step of SOW section 7 is decided** and written into the message.
8. **The date:** send before the testnet reset of 2026-12-16 if you can, so that the explorer links still open. Horizon's records are committed either way.

## English

> Subject: Dustin (second Instaward): the evidence of completion
>
> Hello,
>
> The second Dustin Instaward is complete, and the evidence is ready for your checklist (SOW section 6.2). Everything is public and opens in a browser without any tooling. The repository is tagged `v0.2.0`.
>
> - Repository: <https://github.com/mkaya13/dustin>
> - The npm package 0.2.0, with its provenance: `<pending: the npm page of 0.2.0>`
> - The evidence package, mapped row by row to the SOW (6.1, 6.2 and the tracker): `<pending: the link to evidence/instaward-2/README.md on main>`
> - The 60-second video of a close from the browser, signed in a wallet: `<pending: the YouTube link of the wallet-close video>`
>
> **The three deliverables of SOW 6.1:**
>
> 1. **Deliverable 1, wallet signing.**
>    - A messy testnet account closed from the hosted page. Each transaction was signed in a browser wallet, and a sponsor paid every fee: `<pending: the link to the wallet close's summary>`.
>    - The closed account on the explorer: `<pending: the explorer link of the closed account>`.
>    - The page itself: <https://dustin-pebk.onrender.com/>.
>    - For any other signer, the command line can also export the unsigned transactions: `<pending: the link to the export's documentation>`.
> 2. **Deliverable 2, sponsor limits and 0.2.0.**
>    - The sponsor's rules on one page, readable without code: `<pending: the link to docs/sponsor-policy.md on main>`.
>    - The tests in CI, with one test-matrix row per guard: `<pending: the CI run link>`. The screenshots and logs: `<pending: the link to evidence/tests/ on main>`.
>    - The npm page of 0.2.0 with its provenance: the link above.
> 3. **Deliverable 3, pilot and customer discovery.**
>    - `<pending: the number>` conversations with teams across wallets, onboarding SDKs, anchors and bootcamp organisers, summarised without names: `<pending: the link to evidence/pilot/call-notes.md on main>`. I sent you the full notes separately on `<pending: the date>`.
>    - `<pending: the number>` developer(s) outside the project closed `<pending: the number>` testnet accounts with their own sponsor key: `<pending: the link to evidence/pilot/README.md on main>`. Their written feedback, and what changed because of it: `<pending: the link to evidence/pilot/feedback-log.md on main>`.
>    - A recorded demo session (unlisted): `<pending: the unlisted link of the demo session>`.
>    - What this round taught us: `<pending: the link to the week-4 section of docs/customer-development-plan.md on main>`.
>
> **What is not done, or differs from the SOW:** `<pending: each item with its reason, or "nothing">`
>
> **Next step (SOW section 7):** `<pending: the next step>`
>
> The testnet is scheduled to reset on 2026-12-16. Every transaction above is also committed in the repository as Horizon's own record, so the evidence stays checkable after the reset.
>
> Thank you,
> `<pending: the builder's signature as used with the chapter lead>`

## Türkçe

> Konu: Dustin (ikinci Instaward): tamamlama kanıtları
>
> Merhaba,
>
> Dustin'in ikinci Instaward'ı tamamlandı ve kanıtlar kontrol listeniz (SOW bölüm 6.2) için hazır. Her şey herkese açık ve hiçbir araç gerekmeden tarayıcıda açılıyor. Depo `v0.2.0` etiketiyle işaretli.
>
> - Depo: <https://github.com/mkaya13/dustin>
> - Kaynağı doğrulanabilir (provenance) 0.2.0 npm paketi: `<pending: the npm page of 0.2.0>`
> - SOW'a satır satır eşlenmiş kanıt paketi (6.1, 6.2 ve takip tablosu): `<pending: the link to evidence/instaward-2/README.md on main>`
> - Tarayıcıdan, cüzdanla imzalanarak yapılan bir kapanışın 60 saniyelik videosu: `<pending: the YouTube link of the wallet-close video>`
>
> **SOW 6.1'in üç teslimatı:**
>
> 1. **Teslimat 1, cüzdanla imzalama.**
>    - Barındırılan sayfadan kapatılan dağınık bir testnet hesabı. Her işlem bir tarayıcı cüzdanında imzalandı ve her ücreti bir sponsor ödedi: `<pending: the link to the wallet close's summary>`.
>    - Kapatılan hesap explorer'da: `<pending: the explorer link of the closed account>`.
>    - Sayfanın kendisi: <https://dustin-pebk.onrender.com/>.
>    - Başka imzalayıcılar için komut satırı, imzasız işlemleri dışa da aktarabiliyor: `<pending: the link to the export's documentation>`.
> 2. **Teslimat 2, sponsor limitleri ve 0.2.0.**
>    - Sponsorun kuralları, kod okumadan anlaşılabilen tek bir sayfada: `<pending: the link to docs/sponsor-policy.md on main>`.
>    - CI'daki testler, her koruma (guard) için test matrisinde bir satırla: `<pending: the CI run link>`. Ekran görüntüleri ve kayıtlar: `<pending: the link to evidence/tests/ on main>`.
>    - 0.2.0'ın provenance bilgisini gösteren npm sayfası: yukarıdaki link.
> 3. **Teslimat 3, pilot ve müşteri keşfi.**
>    - Cüzdan, onboarding SDK'sı, anchor ve bootcamp düzenleyicisi ekipleriyle `<pending: the number>` görüşme, isimsiz olarak özetlendi: `<pending: the link to evidence/pilot/call-notes.md on main>`. Tam notları size ayrıca `<pending: the date>` tarihinde gönderdim.
>    - Proje dışından `<pending: the number>` geliştirici, kendi sponsor anahtarıyla `<pending: the number>` testnet hesabı kapattı: `<pending: the link to evidence/pilot/README.md on main>`. Yazılı geri bildirimleri ve bu yüzden değişenler: `<pending: the link to evidence/pilot/feedback-log.md on main>`.
>    - Kaydedilmiş bir demo oturumu (liste dışı): `<pending: the unlisted link of the demo session>`.
>    - Bu turdan öğrendiklerimiz: `<pending: the link to the week-4 section of docs/customer-development-plan.md on main>`.
>
> **Yapılmayan ya da SOW'dan farklı olan:** `<pending: each item with its reason, or "nothing">`
>
> **Sonraki adım (SOW bölüm 7):** `<pending: the next step>`
>
> Testnet'in 2026-12-16'da sıfırlanması planlı. Yukarıdaki her işlem, Horizon'un kendi kaydı olarak depoya da işlendi; dolayısıyla kanıtlar sıfırlamadan sonra da kontrol edilebilir.
>
> Teşekkürler,
> `<pending: the builder's signature as used with the chapter lead>`
