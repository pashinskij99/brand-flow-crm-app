# BrandFlow · Screen recipes

Use one matching section. Paths are product shorthand. Match them to real App Router segments before editing. UI lists are candidates for inspection. The scope of the user's task decides which to use. Flow numbers refer to the bundled product snapshot. When live docs change, prefer the maintained version.

## team | Команда · /settings/team
Flow 18.1
UI button avatar badge table dialog field input select dropdown-menu alert-dialog skeleton alert

Owner only. Ask “Who has access, who is waiting and can I invite one more?” Use the parent settings shell. Top row "Команда" and "Запросити". Under the title put one seat sentence from subscription data. Then full-width "Учасники" and "Запрошення" with real counts. Avoid three KPI cards, a narrow right rail and duplicate email. See TEAM-REVIEW.md.

- Member row = initials, full name with email once beneath, localized role, real status, last login if supplied. Joining date is a different field. Hide unsupported columns and irrelevant menus. Never disable the last owner.
- Invitation row = email, role, expiry in Kyiv, "Очікує" only for a pending invitation, actions by row. Revoke via AlertDialog naming the email and loss of link validity. No global pending lock on unrelated rows.
- Dialog = "Запросити до команди", Email, Роль, Скасувати, "Надіслати запрошення". Only roles permitted by server and product, never OWNER. No silent MEMBER → друкар mapping. Keep values on failure. A duplicate offers resend. No seats shows a persistent explanation and a permitted billing path. Unlimited has no meter.
- On phones stack identity then role/status and date. Put actions in a named menu. Partial errors stay in their section. When only owner exists keep that row. Do not confuse zero invitations with no team.
- Prove opening the dialog, rejecting invalid email, one request on double submit, a failed retry, revoking the correct invitation and a denied direct visit.

## invite | Прийняття запрошення · /invite/:token
Flow 6.6
UI card button field input alert skeleton

Private entry, single narrow column. Preview first. Show only server-approved brand, role and masked recipient. If logged out with an existing account, offer sign-in retaining the invitation context. Matched account sees "Приєднатися". New user sees only contract-required registration fields and locked email, no brand name input. Wrong account sees "Змінити акаунт". Joining uses the existing session workflow. Never accept just by opening a link.

Expired → "Запрошення вже не діє. Попросіть власника надіслати нове." Revoked → "Запрошення відкликано". Used → offer sign-in or open the authorized brand. Capacity issue → explain who can free a seat. No attempt to burn the token. Keep tokens out of logs, analytics, snapshots and shared URLs. Test direct load, account mismatch, used token and lost network.

## auth | Вхід і реєстрація · /sign-in, /sign-up, /verify-email, /forgot-password, /reset-password, /select-brand
Flow 6.1 6.2 6.3 6.4 6.5
UI button field input checkbox input-group alert separator

Centered single column, no dashboard chrome. Form width 400–448px. Title, one short sentence if necessary, labels above inputs, primary full-width submit, quiet alternative. Use autocomplete, visible password toggle label, field error and accessible summary. Keep working OAuth if present. No fabricated social providers.

Owner signup can create a brand. Invite signup cannot. Respect validation schemas and terms as implemented. Preserve generic account recovery messaging, server cooldown and safe local return path. Verification waiting, expired, already verified, throttled and network failure are distinct. A single brand can skip selection when allowed. Never expose other brands. Check keyboard submit, failed sign-in and narrow mobile layout.

## onboarding | Початок роботи · /onboarding
Flow 7
UI progress button field input checkbox alert

Owner after verification. One step per view with "Крок 2 з 5", title and one decision. Brand → sizes → colors → Nova Poshta → Instagram. Back preserves edits. Offer later where allowed. Require a size. A closed Meta window is an unfinished connection. Restore the saved step if supported. Never persist an API key in browser storage. Test reload and skipped integrations.

## shell | Навігація та ролі · /
Flow 5
UI sidebar breadcrumb avatar dropdown-menu sheet button alert

Reuse the shared dashboard layout. Desktop sidebar order = Головна, Direct, Замовлення, Виробництво, Товари, Склад, Клієнти, Звіти, Налаштування. Scope to allowed, implemented destinations. Top bar shows active brand and account. Counters only for real unread Direct and active jobs. Separator before settings. Keep visible selected state plus aria-current.

Phone has "Ще" in the header. Bottom shortcuts Direct / Замовлення / Дошка / Склад. Printer gets Дошка / Завдання / Залишки. Never expose denied destinations. Use the active role's available routes. Do not bury order or shipment creation. Reserve safe-area space. Brand suspension and unverified access block entry. Prioritize expired trial, then integrations, then upcoming trial end. Collapse 3+ non-blocking alerts into one expandable summary. Test brand switch, long names and 320px.

## dashboard | Головна · /dashboard
Flow 8
UI card button skeleton alert empty

Start with work needing intervention. Group actionable counts for today's orders, unpaid, unread, stuck jobs and shipment problems by workflow. Link to equivalent populated filters where supported. Separate monthly revenue from profit. No invented trends or dates. Printer sees own jobs and spoilage without prices or Direct. Viewer gets no create CTA. Skeleton per section. Empty offers a first order or Direct when permitted. Test one failed counter and restricted role.

## inbox | Direct · /inbox, /inbox/:conversationId
Flow 9
UI input-group button avatar badge textarea sheet alert skeleton

Wide = conversations / thread / customer context. Collapse customer into a Sheet on medium. Phone opens a full conversation with back navigation and retained scroll. Pin "Створити замовлення" near the chat header. Keep composer above the keyboard. Search name, handle or phone. Filters include unread, in progress, with order, closed.

Only scroll on new messages when near bottom. Distinguish disconnected, reply window closed, unsent and offline. Preserve unsent text. Retry only a failed message. No promise of offline delivery. Carry the selected customer and Instagram channel into the existing new order flow. Test incoming message while scrolled up and missing customer.

## orders | Замовлення · /orders
Flow 10.1
UI button input-group table badge select sheet empty skeleton alert

Header "Замовлення" + "Нове замовлення" for writers. Search by number, phone, surname or ТТН when supported. Show status and compact "Фільтри" for channel, period, unpaid and delivery issues. Keep existing URL state for supported filters and restore list on Back. Avoid persisting private search strings unnecessarily.

Rows show number and date, client and channel, fulfillment status, separate payment label, right-aligned UAH amount. Keep the number a real link. Phone = number + amount, customer, two labeled statuses. No horizontal page scroll. Read-only hides create. Empty "Ще немає замовлень" differs from "За цими фільтрами замовлень немає" + reset. Test unpaid shipped, partial paid, long name and stale refresh.

## order-new | Створення · /orders/new
Flow 10.2
UI field input combobox select button table dialog alert separator textarea

Use a full page. Left groups Клієнт і канал → Товари → Знижка → Доставка → Оплата та нотатка. Right summary 288–320px when room permits, otherwise after fields. "Підтвердити замовлення" primary. "Зберегти чернетку" secondary. Mobile summary must not obscure validation. No nested forms. Retain supplied Direct values.

Row selects model → print or blank → color → size → quantity and price. Resolve a variant, show available units and stock/print split from trusted data before confirming. Enforce real backorder setting. A discount needs a reason when applicable. Hide irrelevant shipping fields on pickup. Require the correct Nova Poshta destination and recipient phone. Explain margin warning without revealing restricted costs. Test quantity above available, duplicate submit, changed stock, invalid branch and leaving dirty.

## order | Картка замовлення · /orders/:orderId
Flow 10.3
UI badge button table alert-dialog dialog field input dropdown-menu

Header number, channel, total, independent order and payment status. Main surface contains items and production state. Side shows recipient and shipping. One next action follows server state. Draft → confirm. Confirmed → record payment if due. Producing → view tasks. Ready → create ТТН or mark pickup. Shipped → track. Cancelled/returned → read only. Only allow transitions in contract.

Payment supports partial amount, method and date. Cancellation needs reason and notice about items already printing. Avoid double payment on timeout. Printer sees only allowed tasks without prices. Test already issued ТТН, restricted user and missing order.

## shipment | Нова пошта · /orders/:orderId/shipment
Flow 11
UI field input combobox select button alert alert-dialog

Show recipient + destination first, package and payer next, cash-on-delivery separately from declared value. Use server-prefilled values. Quote and creation are separate actions. No shipment screen for pickup. Missing branch points to field. Draft or invalid connection explains what to fix and who can fix it. Existing active waybill replaces create with number, status and sticker. After uncertain response reconcile before enabling retry. No cancellation after handoff. Test duplicate create, invalid key and paid order with zero collection.

## return | Повернення · /orders/:orderId/return
Flow 12
UI table checkbox input select radio-group button alert

List shipped quantities and allowed return quantities. For each row show reason and resellable vs waste. Refund is a separate decision with partial amount if applicable. Show impact on inventory and money before confirmation. Uncollected unpaid COD cannot be refunded. Before shipping point to cancellation. Test excessive quantity, no payment and mixed condition.

## production | Дошка й завдання · /production, /production/:jobId
Flow 13
UI button badge select tabs sheet alert field input

Stages follow brand configuration. Default sequence Прийнято → Матеріали → Друк → Перевірка → Пакування → Готово. Header and count per lane. Each job shows order, thumbnail or meaningful fallback, print, model, color, size × quantity, customer, deadline and blocking reason if present. No prices for printer. Filter all/mine/overdue/blocked.

Wide lanes may scroll inside their own region. Always provide a keyboard-accessible "Наступний етап" alternative to dragging. Phone uses a stage selector or grouped list with large action. Viewer has no move actions. A missing blank blocks printing. A concurrent move refreshes the job and explains what changed. Spoilage asks count, reason and reprint. No silent cancellation. Test depleted blanks, last stage and lost update.

## catalog | Товари й принти · /products, /prints
Flow 14
UI table input field checkbox button badge progress alert-dialog

Search models by name or SKU. Distinguish model, print, blank and finished variant. Product edit groups basics, media, prices with permission checks, sizes and colors, allowed prints and variant matrix. Enable/disable combinations without losing edited rows. Narrow screens edit one variant at a time. Activation needs a valid combination and required price. Highlight duplicate SKU on the row. Separate public mockups and private print files. Failed uploads preserve draft. Archive existing items. Test missing image, duplicate SKU and printer without costs.

## stock | Склад · /stock, /stock/receive, /stock/:variantId
Flow 15
UI table input combobox badge button field alert

Search by SKU plus low stock filter. Show actual variant with size, color, print and explicit Заготовка / Готове. Right-align На складі / Резерв / Доступно, emphasize available. Physical 8, reserved 3 means available 5. Never conflate a blank and its printed equivalent. On phone keep all three labeled quantities. History is a movement timeline. Receive positive quantities as one batch. Adjustment requires a comment. Test zero, insufficient permission and uncertain submit.

## customers | Клієнти · /customers
Flow 16
UI input table button field textarea alert

Search by phone, name, Instagram handle. Show recognizable identity once, then contact and available next action. Detail combines contact data with order, return, delivery and message timeline. Warn and link to an existing duplicate phone without an invented merge. Use +380 format guidance, permit missing phone where allowed. Chat link only with conversation. Archive instead of permanent delete. Test duplicate, missing handle and disconnected Instagram.

## reports | Звіти · /reports
Flow 17
UI tabs select table button skeleton alert

Period control, relevant table then allowed export. Prefer meaningful columns over decorative charts. Label revenue vs margin, unit and date range. Hide restricted data entirely. Printer sees only authorized spoilage info. A long running report stays pending. Empty period shows "За цей період немає замовлень" and a date action. Test missing margin permission and zero rows.

## settings | Бренд, підписка й інтеграції · /settings
Flow 18.2 19
UI field input button switch alert alert-dialog

Owner only. One section and save action per independent task. Show current connection and last safe identifier before edit. Mask keys. Never restore a saved secret to an input. Distinguish test connection from save. Disconnect explains effect on reading and sending. Keep existing shipments accessible when setup fails. Production steps preserve required endpoints and guard hiding populated columns. Billing gives actual plan, limits, trial end and allowed actions. Protect unsaved work. Test missing key, rejected save and expired trial.

## profile | Профіль, безпека, сесії · /me
Flow 20
UI field input button select table alert-dialog

Separate profile, password and device sessions. Mark this session with text. Make "Вийти на інших пристроях" distinct from "Вийти скрізь". Confirm broad sign-out with explicit consequence. Validate password errors without echoing secrets. Test failed current password, navigation with edits and this session ending.

## system | Доступ, мережа, системні екрани
Flow 21
UI alert button skeleton empty

Unknown or other-brand record → same "Не знайдено" surface. Forbidden route within the current brand → "Немає доступу" with safe Home or Board action. Avoid private-content flashes. Expired session → established login flow with a validated local destination. Lost connection keeps visible data marked stale and preserves form edits in memory. Reconcile uncertain writes. Expired trial keeps authorized reads and explains unavailable actions. Test known forbidden, foreign ID and no network.
