"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useT } from "@/lib/use-t";
import type { PublicSettings, ShareSettings } from "@/lib/settings";
import { normalizeHomeSections } from "@/lib/theme";
import { normalizeCustomOptions } from "@/lib/custom-options";
import { saveSettings } from "./actions";
import { LookFields } from "./look-fields";
import { ImageInput } from "@/components/admin/image-input";

type Field = keyof PublicSettings;

export function SettingsForm({ settings, share, canUpload }: { settings: PublicSettings; share: ShareSettings; canUpload: boolean }) {
  const t = useTranslations("admin.settings");
  const tc = useTranslations("common");
  const tt = useT();
  const [state, action, pending] = useActionState(saveSettings, undefined);
  const bad = new Set(state && !state.ok ? state.fields ?? [] : []);

  const text = (name: Field, opts: { dir?: "ltr" | "rtl"; type?: string; textarea?: boolean; placeholder?: string; hint?: string } = {}) => {
    const value = (settings[name] ?? "") as string | number;
    const cls = `input ${bad.has(name) ? "border-red-500 ring-2 ring-red-100" : ""}`;
    return (
      <label className="block space-y-1">
        <span className="text-sm font-medium">{t(name)}</span>
        {opts.textarea ? (
          <textarea name={name} defaultValue={value} dir={opts.dir} rows={2} className={cls} />
        ) : (
          <input name={name} type={opts.type ?? "text"} defaultValue={value} dir={opts.dir} placeholder={opts.placeholder} className={cls} />
        )}
        {opts.hint && <span className="block text-xs text-neutral-500">{opts.hint}</span>}
      </label>
    );
  };

  return (
    <form action={action} className="space-y-6">
      <Section title={t("identity")}>
        {text("storeNameAr", { dir: "rtl" })}
        {text("storeNameEn", { dir: "ltr" })}
        {text("taglineAr", { dir: "rtl" })}
        {text("taglineEn", { dir: "ltr" })}
        {text("logoUrl", { dir: "ltr", type: "url" })}
        {/* type="text", not "url": a site path like /custom/favicon.svg must pass (the server accepts URL or path). */}
        {text("faviconUrl", {
          dir: "ltr",
          type: "text",
          placeholder: "https://… / /custom/favicon.svg",
          hint: tt("رابط كامل https://… أو مسار بالموقع /custom/…", "https://… or /custom/…"),
        })}
        <div className="space-y-1 md:col-span-2">
          <span className={`text-sm font-medium ${bad.has("ogImageUrl") ? "text-red-600" : ""}`}>{tt("صورة المشاركة الافتراضية (og:image)", "Default share image (og:image)")}</span>
          <ImageInput name="ogImageUrl" defaultValue={settings.ogImageUrl} folder="settings" canUpload={canUpload} placeholder="https://… / /custom/og.jpg" />
          <p className="text-xs text-neutral-500">{tt("رابط كامل https://… أو مسار بالموقع /custom/…", "https://… or /custom/…")}</p>
          <p className="text-xs text-neutral-500">
            {tt(
              "بتظهر لما حدا يشارك رابط صفحة ما إلها صورة. الأفضل 1200×630. الأيقونة والصورة بتقبل رابط كامل أو مسار بالموقع مثل /custom/favicon.svg",
              "Shown when someone shares a page that has no image of its own. Best at 1200×630. The favicon and this image accept a full URL or a site path like /custom/favicon.svg",
            )}
          </p>
        </div>
        {/* Link previews (WhatsApp, Instagram, Facebook): empty → store name / tagline. */}
        <ShareField name="shareTitleAr" label={tt("عنوان المشاركة (عربي)", "Share title (Arabic)")} value={share.titleAr} max={120} dir="rtl" bad={bad.has("shareTitleAr")} />
        <ShareField name="shareTitleEn" label={tt("عنوان المشاركة (إنجليزي)", "Share title (English)")} value={share.titleEn} max={120} dir="ltr" bad={bad.has("shareTitleEn")} />
        <ShareField name="shareDescriptionAr" label={tt("وصف المشاركة (عربي)", "Share description (Arabic)")} value={share.descriptionAr} max={300} dir="rtl" bad={bad.has("shareDescriptionAr")} textarea />
        <ShareField name="shareDescriptionEn" label={tt("وصف المشاركة (إنجليزي)", "Share description (English)")} value={share.descriptionEn} max={300} dir="ltr" bad={bad.has("shareDescriptionEn")} textarea />
        <p className="text-xs text-neutral-500 md:col-span-2">
          {tt(
            "عنوان ووصف الرابط لما ينشارك على واتساب وإنستغرام وفيسبوك. إذا تركتهم فاضيين بنستعمل اسم المتجر والشعار النصي. صفحات المنتجات بتظهر اسم المنتج وسعره وصورته.",
            "Title and description shown when a link is shared on WhatsApp, Instagram and Facebook. Leave empty to use the store name and tagline. Product pages show the product's name, price and photo.",
          )}
        </p>
        <p className="text-xs text-neutral-500 md:col-span-2">{t("uploadHint")}</p>
      </Section>

      <Section title={t("marketing")}>
        <p className="text-sm text-neutral-600 md:col-span-2">
          {tt("شريط الإعلانات، الواجهة والمنتجات المختارة صاروا بصفحة", "The announcement bar, hero and featured picks are now on")}{" "}
          <Link href="/admin/home" className="link">
            {tt("الصفحة الرئيسية", "Home page")}
          </Link>
        </p>
        {text("metaPixelId", { dir: "ltr" })}
        {text("gaMeasurementId", { dir: "ltr" })}
      </Section>

      <Section title={t("appearance")}>
        <ColorField name="primaryColor" label={t("primaryColor")} initial={settings.primaryColor} />
        <ColorField name="accentColor" label={t("accentColor")} initial={settings.accentColor} />
        <LookFields
          font={settings.fontFamily}
          radius={settings.radius}
          sections={normalizeHomeSections(settings.homeSections)}
          sizeAssistant={settings.showSizeAssistant}
          themeDefault={settings.themeDefault}
          themeToggle={settings.themeToggle}
          options={normalizeCustomOptions(settings.customOptions)}
        />
      </Section>

      <Section title={t("contact")}>
        {text("phone", { dir: "ltr", type: "tel" })}
        {text("whatsapp", { dir: "ltr", type: "tel" })}
        {text("email", { dir: "ltr", type: "email" })}
        <div className="hidden md:block" />
        {text("addressAr", { dir: "rtl", textarea: true })}
        {text("addressEn", { dir: "ltr", textarea: true })}
      </Section>

      <Section title={t("social")}>
        {text("instagramUrl", { dir: "ltr", type: "url" })}
        {text("facebookUrl", { dir: "ltr", type: "url" })}
        {text("tiktokUrl", { dir: "ltr", type: "url" })}
      </Section>

      <Section title={t("inventory")}>
        <label className="block space-y-1">
          <span className="text-sm font-medium">{t("currencyCode")}</span>
          <select name="currencyCode" defaultValue={settings.currencyCode} className="input">
            <option value="ILS">₪ ILS</option>
            <option value="JOD">JOD</option>
            <option value="USD">$ USD</option>
            <option value="EUR">€ EUR</option>
          </select>
        </label>
        {text("lowStockThreshold", { type: "number" })}
        {text("exchangeDays", { type: "number" })}
      </Section>

      <div className="sticky bottom-0 flex items-center gap-3 border-t bg-neutral-50/90 py-4 backdrop-blur">
        <button type="submit" disabled={pending} className="btn-primary min-w-28">
          {pending ? tc("saving") : tc("save")}
        </button>
        {state?.ok && <span className="text-sm text-green-700">✓ {tc("saved")}</span>}
        {state && !state.ok && (
          <span role="alert" className="text-sm text-red-600">
            {state.error === "invalid" ? t("invalid") : tc("errorGeneric")}
          </span>
        )}
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-2xl border bg-white p-5">
      <legend className="px-2 text-base font-semibold">{title}</legend>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function ShareField(props: { name: string; label: string; value: string | null; max: number; dir: "rtl" | "ltr"; bad: boolean; textarea?: boolean }) {
  const cls = `input ${props.bad ? "border-red-500 ring-2 ring-red-100" : ""}`;
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{props.label}</span>
      {props.textarea ? (
        <textarea name={props.name} defaultValue={props.value ?? ""} dir={props.dir} maxLength={props.max} rows={2} className={cls} />
      ) : (
        <input name={props.name} defaultValue={props.value ?? ""} dir={props.dir} maxLength={props.max} className={cls} />
      )}
    </label>
  );
}

function ColorField({ name, label, initial }: { name: string; label: string; initial: string }) {
  const [value, setValue] = useState(initial);
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="h-10 w-14 cursor-pointer rounded border"
          aria-label={label}
        />
        <input
          name={name}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          pattern="^#[0-9a-fA-F]{6}$"
          dir="ltr"
          className="input font-mono"
        />
      </div>
    </label>
  );
}
