import { useTranslation } from "react-i18next";

import { LINKS } from "@/shared/config";
import { Section, cx, WarningIcon } from "@/shared/ui";

import { styles } from "./Feedback.styles";

export const ROOT = "Feedback";

export const Feedback = () => {
  const { t } = useTranslation();

  return (
    <div data-testid={ROOT}>
      <Section id="feedback" title={t("Something wrong?")} testId={`${ROOT}--section`}>
        <p className={cx(styles.lead)} data-testid={`${ROOT}--lead`}>
          {t(
            "Write in the issues: include your language and the mod version. A screenshot or log helps.",
          )}
        </p>
        <a
          className={cx(styles.button)}
          href={`${LINKS.issues}/new?template=bug_report.yml`}
          data-testid={`${ROOT}--button`}
        >
          <WarningIcon size={18} />
          {t("Report a problem")}
        </a>
        <p className={cx(styles.note)}>
          {t("A GitHub account is needed for the issue form. No account? Ask on Boosty.")}
        </p>
      </Section>
    </div>
  );
};
