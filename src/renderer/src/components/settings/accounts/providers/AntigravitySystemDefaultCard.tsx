import { useTranslate } from '@/i18n/use-translate'
import type { ProviderRateLimits } from '../../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { AccountCard, AccountCardTag } from '../account-card'
import { AccountCardUsage, AccountUsageDetails } from '../account-card-usage'
import { joinAccountDetails } from '../scope/accounts-pane-runtime'

export function AntigravityAdcCard({ chatsOnAgy }: { chatsOnAgy: boolean }): React.JSX.Element {
  const t = useTranslate()
  return (
    <AccountCard
      title={t('accounts.antigravity.adcTitle', 'gcloud credentials')}
      tags={
        <AccountCardTag tone="runtime">
          {t('accounts.antigravity.environment', 'Environment')}
        </AccountCardTag>
      }
      detail={
        <span className="min-w-0">
          {chatsOnAgy
            ? t(
                'accounts.antigravity.adcAuth',
                'AGY_ADC_AUTH is set, so agy and chats use gcloud · unset it to use a Google account'
              )
            : t(
                'accounts.antigravity.adcAuthTerminal',
                'AGY_ADC_AUTH is set, so agy in the terminal uses gcloud · unset it to use a Google account'
              )}
        </span>
      }
    />
  )
}

export function AntigravitySystemDefaultCard(props: {
  active: boolean
  readOnly: boolean
  email: string | null
  runtimeLabel: string
  limits?: ProviderRateLimits
  error: React.ReactNode
  selecting: boolean
  busy: boolean
  onSelect: () => void
}): React.JSX.Element {
  const { active, readOnly, email, runtimeLabel, limits, error, selecting, busy, onSelect } = props
  const t = useTranslate()
  const systemLabel = t('auto.components.settings.AccountsPane.f2a265f8c7', 'System default')
  const title = email
    ? t('accounts.antigravity.systemDefaultNamed', 'System default: {{value0}}', { value0: email })
    : systemLabel
  const label = joinAccountDetails([
    t('accounts.antigravity.title', 'Antigravity'),
    systemLabel,
    email
  ])
  return (
    <AccountCard
      title={title}
      label={label}
      active={active}
      selecting={selecting}
      selectDisabled={busy}
      usage={
        active && limits ? (
          <AccountCardUsage provider="antigravity" reading={limits} isRefreshing={false} t={t} />
        ) : undefined
      }
      info={active && limits ? <AccountUsageDetails limits={limits} /> : undefined}
      detail={
        error ?? (
          <span className="truncate">
            {t(
              'accounts.antigravity.systemDefaultDetail',
              'Use the Antigravity login on {{value0}}.',
              { value0: runtimeLabel }
            )}
          </span>
        )
      }
      onSelect={readOnly ? undefined : onSelect}
    />
  )
}
