use super::UiKey;

pub(super) const fn t_fa(key: UiKey) -> &'static str {
    match key {
        UiKey::BrandName => "اکساید تک | Oxide-OS",
        UiKey::BrandTagline => "سیستم‌های نهفته صنعتی و کارخانه هوشمند مبتنی بر Rust",
        UiKey::NavShowcase => "معرفی و کاتالوگ",
        UiKey::NavManifesto => "فلسفه مهندسی",
        UiKey::NavArchitecture => "معماری سیستم",
        UiKey::NavProducts => "ماژول‌های سخت‌افزاری",
        UiKey::NavLeadership => "معماران سیستم",
        UiKey::NavContact => "تماس مهندسی",
        UiKey::NavExecutive => "داشبورد مدیریت و BI",
        UiKey::NavWorkbench => "میز کار تولید (MES)",
        UiKey::NavOpsWms => "انبار، BOM و تدارکات",
        UiKey::NavPricing => "موتور قیمت‌گذاری پویا",
        UiKey::NavAccounting => "حسابداری v2 و چک صیادی",
        UiKey::NavCrmVip => "پورتال OEM ویژه و CRM",
        UiKey::NavLogistics => "لجستیک و استعلام تامین",
        UiKey::NavHr => "تایم‌تراکر، حضور و کالیبراسیون",
        UiKey::NavCms => "مدیریت محتوا (CMS)",
        UiKey::NavSettings => "تنظیمات سیستم",
        UiKey::HeroStatus => "Rust no_std · RTIC v2 · سیستم‌های نهفته صنعتی",
        UiKey::HeroTitle => "نسل جدید سیستم‌های نهفته و کنترلرهای آزمایشگاهی",
        UiKey::HeroSubtitle => {
            "ترکیب ۲۳ سال تجربه طراحی سخت‌افزار با ایمنی حافظه Rust برای کارکرد پایدار ۲۴/۷ در تجهیزات صنعتی و آزمایشگاهی."
        },
        UiKey::HeroCtaPrimary => "مشاهده ماژول‌های صنعتی",
        UiKey::HeroCtaSecondary => "درخواست استعلام OEM",
        UiKey::PillarVerticalOwnership => "مالکیت عمودی کامل از Altium تا HMI",
        UiKey::PillarRticDeterminism => "قطعی‌گرایی زمان کامپایل با RTIC v2",
        UiKey::PillarFixedPointMath => "ریاضیات ممیز ثابت و کنترلر MPC کالمن",
        UiKey::PillarZeroHeapPurity => "خلوص بدون تخصیص پویا (Zero-Heap)",
        UiKey::PillarSovereignHmi => "میکروکرنل مستقل و رابط گرافیکی Slint",
        UiKey::PillarEmiEmcSafety => "انطباق صنعتی EMI/EMC و ایمنی عملکردی",
        UiKey::Mod01LaminarName => "واحد کنترل جریان هوای لمینار (هود)",
        UiKey::Mod01LaminarSpecs => {
            "تاخیر کمتر از ۵۰۰ میکروثانیه | STM32F407 | رله‌های اینترلاک ایمنی"
        },
        UiKey::Mod02MixerName => "کنترلر روتاتور و میکسر دقیق آزمایشگاهی",
        UiKey::Mod02MixerSpecs => {
            "دقت سرعت ±۰.۱ دور | درایور FOC براشلس | نمایشگر ۶۰ فریم"
        },
        UiKey::Mod03ThermalMpcName => "کنترلر حرارتی فضای‌حالت MPC با فیلتر کالمن",
        UiKey::Mod03ThermalMpcSpecs => {
            "پایداری دما ±۰.۰۱ درجه | همگام‌سازی چند MCU زیر ۱ میکروثانیه"
        },
        UiKey::Mod04IncubatorOvenName => "کنترلر آون و انکوباتور یکنواختی بالا",
        UiKey::Mod04IncubatorOvenSpecs => {
            "بازه +۵ تا ۲۵۰ درجه | یکنواختی ±۰.۳ درجه | دو محدودکننده ایمنی"
        },
        UiKey::Mod05RefrigeratedIncubatorName => "کنترلر انکوباتور یخچال‌دار بیولوژیکی",
        UiKey::Mod05RefrigeratedIncubatorSpecs => {
            "بازه -۱۰ تا +۶۰ درجه | کنترل کمپرسور اینورتر | قفل ضدیخ"
        },
        UiKey::Mod06AutoclaveName => "کنترلر ایمنی‌بحرانی اتوکلاو آزمایشگاهی",
        UiKey::Mod06AutoclaveSpecs => {
            "فشار ۴.۵ بار | دو ترنسدیوسر مستقل | ثبت چرخه رمزنگاری‌شده"
        },
        UiKey::Mod07EdgeVisionName => "نود بینایی ماشین صنعتی (Edge Vision)",
        UiKey::Mod07EdgeVisionSpecs => {
            "پردازش ۶ تاپس NPU | بازرسی بصری بلادرنگ بدون نیاز به ابر"
        },
        UiKey::Mod08TelemetryMeshName => "شبکه مش تله‌متری بی‌سیم صنعتی",
        UiKey::Mod08TelemetryMeshSpecs => {
            "تاخیر زیر ۲۰ میلی‌ثانیه | MQTT بدون هیپ | رمزنگاری TLS 1.3"
        },
        UiKey::Mod09DiagnosticSlmName => "هسته تشخیص خطای محلی (On-Device Core)",
        UiKey::Mod09DiagnosticSlmSpecs => {
            "استقرار ۱۰۰٪ محلی روی لینوکس صنعتی بدون خروج داده"
        },
        UiKey::AuthSignIn => "ورود به سیستم",
        UiKey::AuthSignOut => "خروج از حساب",
        UiKey::AuthPasskey => "ورود بیومتریک با Passkey",
        UiKey::AuthRegisterPasskey => "ثبت کلید امنیتی جدید (اثرانگشت / FaceID)",
        UiKey::AuthUsername => "نام کاربری یا ایمیل",
        UiKey::AuthPassword => "گذرواژه",
        UiKey::AuthRequestOemQuote => "درخواست پروفایل OEM / استعلام برد سفارشی",
        UiKey::AuthSmsDisabledDefault => "تایید پیامکی به صورت پیش‌فرض غیرفعال است",
        UiKey::AuthSessionExpired => "نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.",
        UiKey::AuthRateLimited => "تعداد تلاش بیش از حد مجاز است؛ لطفاً کمی صبر کنید.",
        UiKey::MesStartTimer => "شروع زمان‌سنج کار",
        UiKey::MesStopTimer => "توقف و ثبت کارکرد",
        UiKey::MesLogFault => "ثبت خطای کنترل کیفیت (نیازمند تایید عملیات)",
        UiKey::MesFaultPhotoNote => "شرح خطا و لینک/کد عکس برد معیوب",
        UiKey::MesPendingStrikeApprovals => {
            "خطاهای در انتظار تایید فائز / منیب (۳-Strike)"
        },
        UiKey::MesApproveStrike => "تایید خطا و اعمال استرایک",
        UiKey::MesRejectStrike => "رد گزارش خطا",
        UiKey::MesStationPickPlace => "ایستگاه مونتاژ دستی SMD (فاطمه / مرجان)",
        UiKey::MesStationSensorPrep => "ایستگاه آماده‌سازی سنسور (فاطمه / مرجان)",
        UiKey::MesStationSolderPot => "وان قلع فلت و بک‌پیکینگ (کارن)",
        UiKey::MesStationFinalTest => "تست نهایی Hipot و تریاژ (کارن)",
        UiKey::MesPieceworkEarned => "دستمزد کارمزدی ثبت‌شده",
        UiKey::MesLotQrDormant => "برچسب QR لات غیرفعال است (بدون الزام سریال)",
        UiKey::MesVisualSop => "دستورالعمل تصویری مونتاژ (Visual SOP)",
        UiKey::WmsLowStockAlert => "هشدار کمبود پیش‌ازصفر و قطعات جایگزین",
        UiKey::WmsReorderThreshold => "نقطه سفارش ایمنی",
        UiKey::WmsApprovedSubstitutes => "قطعات جایگزین تاییدشده",
        UiKey::WmsAltiumImport => "ورود BOM آلتیوم (CSV) و بایگانی نسخه قبل",
        UiKey::WmsFirmwareNotesTextOnly => {
            "یادداشت متنی فریمور (آپلود فایل .hex مجاز نیست)"
        },
        UiKey::WmsEcoArchivedReadOnly => "نسخه‌های قبلی PCB فقط-خواندنی بایگانی شدند",
        UiKey::WmsFreightLandedCost => "هزینه باربری خرید (سرشکن در بهای تمام‌شده)",
        UiKey::WmsCompletePaidRma => "تکمیل تعمیر غیرگارانتی (RMA) و صدور فاکتور اتمیک",
        UiKey::WmsBuffer100Boards => "بافر تولید ماهانه ۱۰۰ برد (Sub-Assembly - OX)",
        UiKey::WmsPackRange100To500 => "بسته‌بندی خرید ۱۰۰ تا ۵۰۰ عددی",
        UiKey::CrmVipPortalTitle => "پورتال اختصاصی ۷ مشتری کلیدی OEM",
        UiKey::CrmQuickReorder => "سفارش مجدد سریع برد",
        UiKey::CrmSampleEvaluation => "ارزیابی نمونه مهندسی",
        UiKey::CrmReorderGapRadar => "رادار فاصله سفارش مجدد مشتریان",
        UiKey::SlaRunCheck => "اجرای بررسی SLA دو مرحله‌ای",
        UiKey::SlaPausedForSlip => "توقف تایمر SLA (فیش واریزی در انتظار تایید)",
        UiKey::SlaUploadBankSlip => "ثبت فیش واریزی بانکی",
        UiKey::SlaVerifyBankSlip => "تایید فیش واریزی و آزادسازی سفارش",
        UiKey::SlaJalaliHolidaySkipped => "تعطیلات رسمی/نوروز از شمارش SLA کسر می‌شود",
        UiKey::SlaVipStoreCredit => "اعتبار فروشگاهی OEM (حساب ۲۰۱۰)",
        UiKey::PriceIndexGold => "شاخص طلای ۱۸ عیار",
        UiKey::PriceIndexUsd => "شاخص دلار آزاد (IRR)",
        UiKey::PriceIndexIrr => "شاخص ریالی داخلی",
        UiKey::PriceIndexCustom => "شاخص سفارشی مدیریت",
        UiKey::PriceCheaperBuyMargin => "سود خرید زیر مرجع (حساب ۴۳۰۰ — قیمت برد ثابت)",
        UiKey::PriceOverRefCascade => "رشد بالای مرجع — بروزرسانی زنجیره‌ای BOM",
        UiKey::PriceReferenceHikeAlert => "هشدار تغییر قیمت مرجع و ثبت کار برای فاتح",
        UiKey::AccBalancedJournal => "سند حسابداری دوطرفه (عدد صحیح ریال)",
        UiKey::AccUnbalancedError => {
            "تراز سند برقرار نیست: جمع بدهکار باید دقیقاً برابر بستانکار باشد."
        },
        UiKey::AccCrcRealMargin => "حاشیه سود واقعی جایگزینی (CRC)",
        UiKey::AccHistoricalProfit => "سود دفتری تاریخی",
        UiKey::AccInflationErosion => "فرسایش تورمی سود دفتری",
        UiKey::AccBouncedSayadiCheck => "ثبت برگشت چک صیادی و سند معکوس",
        UiKey::AccCashAdvanceRollover => "انتقال مانده مساعده پرسنلی به ماه بعد",
        UiKey::AccPeriodLocked => "دوره مالی قفل شده است",
        UiKey::AccPrintStatementTitle => "صورت‌حساب رسمی طرف‌حساب اکساید تک",
        UiKey::UnitRial => "ریال",
        UiKey::UnitToman => "تومان",
        UiKey::UnitPiece => "عدد",
        UiKey::UnitBoard => "برد",
        UiKey::UnitHour => "ساعت",
        UiKey::UnitDay => "روز",
        UiKey::TelemetryLiveStream => "تله‌متری زنده سخت‌افزار (SSE)",
        UiKey::TelemetryLoadStep => "فرمان پله بار (Load Step)",
        UiKey::CopilotReadOnlyPlaceholder => {
            "پرسش خواندنی از وضعیت انبار، تولید، چک‌ها یا حاشیه سود CRC..."
        },
        UiKey::CopilotReadOnlyBadge => "فقط-خواندنی · ایزوله بر اساس نقش",
        UiKey::OfflineBanner => {
            "حالت آفلاین فعال است — رویدادهای کارگاه در صف امن ذخیره می‌شوند"
        },
        UiKey::OfflineQueuePending => "رویداد آفلاین در صف همگام‌سازی",
        UiKey::OfflineSyncNow => "همگام‌سازی صف آفلاین",
        UiKey::PwaInstallApp => "نصب اپلیکیشن Oxide-OS روی گوشی",
        UiKey::CommonSave => "ذخیره",
        UiKey::CommonCancel => "انصراف",
        UiKey::CommonApprove => "تایید",
        UiKey::CommonReject => "رد",
        UiKey::CommonDelete => "حذف",
        UiKey::CommonRefresh => "بروزرسانی",
        UiKey::CommonPrint => "چاپ",
        UiKey::CommonLoading => "در حال بارگذاری...",
        UiKey::CommonSuccess => "عملیات با موفقیت انجام شد.",
        UiKey::CommonNetworkError => {
            "خطا در ارتباط با سرور — در صورت آفلاین بودن در صف ذخیره می‌شود."
        },
        UiKey::CommonUnauthorized => "سطح دسترسی شما برای این بخش کافی نیست.",
        UiKey::CommonNotFound => "مورد درخواستی یافت نشد.",
    }
}
