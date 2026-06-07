type Props = {
  title: string;
  subtitle?: string;
  tag?: string;
  actions?: React.ReactNode;
};

/** 商户端页头：仅大标题（无 icon）；固定高度槽位避免切页抖动 */
export function MerchantPageHeader({ title, subtitle, tag, actions }: Props) {
  return (
    <header className="merchant-page__header">
      <div className="merchant-page__title-block merchant-page__title-block--plain">
        <h2 className="merchant-page__title">{title}</h2>
        <div className="merchant-page__header-meta">
          {subtitle ? (
            <p className="merchant-page__subtitle">{subtitle}</p>
          ) : (
            <p className="merchant-page__subtitle merchant-page__subtitle--placeholder" aria-hidden="true">
              &#8203;
            </p>
          )}
          <div className="merchant-page__tag-row">{tag ? <span className="merchant-page__tag">{tag}</span> : null}</div>
        </div>
      </div>
      <div className="merchant-page__actions">{actions ?? null}</div>
    </header>
  );
}
