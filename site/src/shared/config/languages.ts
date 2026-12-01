/** Порядок языков приходит из config/language-priority.json через site_data.mts.
 *  Отдельный модуль — чтобы локали и i18n не тянули друг друга. */
export { LANGS } from "./site.generated";
export type { Lang } from "./site.generated";
