/**
 * Slash command definitions (plain data, no server-only imports: the register
 * script reads this file). Register them with `npm run discord:register`.
 *
 * Discord has no Arabic locale for name_localizations (its list has no "ar"),
 * so the Arabic is in the descriptions instead.
 *
 * default_member_permissions "0": only server admins see the commands by default
 * (give others access in Server Settings → Integrations). The endpoint still only
 * accepts users listed in DISCORD_ADMIN_USER_IDS.
 */

const OPTION = { STRING: 3, INTEGER: 4, ATTACHMENT: 11 } as const;

const guildOnly = { default_member_permissions: "0", contexts: [0], integration_types: [0] };

export const DISCORD_COMMANDS = [
  {
    name: "order",
    description: "Show an order with its buttons · عرض طلب مع الأزرار",
    ...guildOnly,
    options: [{ type: OPTION.INTEGER, name: "number", description: "Order number · رقم الطلب", required: true, min_value: 1 }],
  },
  {
    name: "orders",
    description: "List new (pending) orders · الطلبات الجديدة",
    ...guildOnly,
  },
  {
    name: "confirm",
    description: "Confirm several orders · تأكيد عدة طلبات",
    ...guildOnly,
    options: [
      {
        type: OPTION.STRING,
        name: "numbers",
        description: "Order numbers separated by spaces · أرقام الطلبات مفصولة بمسافات",
        required: true,
        max_length: 300,
      },
    ],
  },
  {
    name: "import",
    description: "Import a supplier file (.xlsx/.csv) as products · استيراد ملف مورّد كمنتجات",
    ...guildOnly,
    options: [
      { type: OPTION.ATTACHMENT, name: "file", description: "Supplier file .xlsx or .csv (max 5 MB) · ملف المورّد", required: true },
      { type: OPTION.STRING, name: "note", description: "Optional note for reading the file · ملاحظة اختيارية", required: false, max_length: 500 },
    ],
  },
];
