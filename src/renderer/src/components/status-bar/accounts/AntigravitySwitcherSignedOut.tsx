import React from 'react'
import { TriangleAlert } from 'lucide-react'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { AccountOwner } from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import type {
  AntigravityAccountState,
  AntigravityAccountTarget
} from '../../../../../shared/agent-accounts/antigravity/antigravity-account-types'
import {
  getOptionalEmailAccountInlineLabel,
  getOptionalEmailAccountPrimaryLabel
} from '../../../../../shared/agent-accounts/managed-account-display-names'
import type {
  AntigravityAccountUsage,
  ProviderRateLimits
} from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { antigravityChatBillingSource } from '@/components/provider-accounts/antigravity-chat-billing-words'
import { InlineUsageSignInAction } from '../usage/InlineProviderUsage'
import { formatTimeAgo } from '../usage/provider-usage-labels'
import type { OwnerUsageRateLimits } from '../usage/use-owner-usage-rate-limits'

export type AntigravitySwitcherRow = {
  id: string | null
  label: string
  inlineLabel: string
  detail?: string
  active: boolean
  /** True when agy already holds this account and launches keep it, so clicking is a no-op. */
  current: boolean
  needsReauth: boolean
  cachedUsage: ProviderRateLimits | null
}

export function resolveAntigravityTarget(
  owner: AccountOwner,
  ownerUsage: OwnerUsageRateLimits
): AntigravityAccountTarget {
  if (owner.wslHostDistro !== null) {
    return { runtime: 'wsl', wslDistro: owner.wslHostDistro }
  }
  const usageTarget = ownerUsage.rateLimits.antigravityTarget
  return usageTarget?.runtime === 'wsl'
    ? { runtime: 'wsl', wslDistro: usageTarget.wslDistro ?? null }
    : { runtime: 'host' }
}

export function antigravityDriftNotes(state: AntigravityAccountState | null) {
  if (!state || state.profileAccounts || state.readOnlySystemDefault) {
    return { launchesUse: null, changed: false }
  }
  const moved =
    state.currentAccount?.unread !== true &&
    state.selectedAccountId !== null &&
    state.activeAccountId !== state.selectedAccountId
  const launchesUse =
    moved &&
    state.restoresSelectionAtLaunch === true &&
    state.activeAccountId !== null &&
    state.accounts.some((account) => account.id === state.selectedAccountId)
      ? state.selectedAccountId
      : null
  return {
    launchesUse,
    changed: moved && (!state.currentAccount || state.activeAccountId === null)
  }
}

export function buildAntigravitySwitcherModel(opts: {
  state: AntigravityAccountState | null
  streamAccounts: readonly AntigravityAccountUsage[]
  activeAccountId: string | null
  selectedAccountId: string | null
  liveAccountId: string | null
  antigravity: ProviderRateLimits
  profileMode: boolean
  readOnlySystemDefault: boolean
  t: Translate
}) {
  const { state, streamAccounts, activeAccountId, selectedAccountId, liveAccountId } = opts
  const { antigravity, profileMode, readOnlySystemDefault, t } = opts
  const { launchesUse, changed } = antigravityDriftNotes(state)
  const systemLabel = t('auto.components.status.bar.StatusBar.c676918adc', 'System default')
  const cachedById = new Map(streamAccounts.map((a) => [a.accountId, a]))
  const savedLabel = t('accounts.antigravity.saved', 'Saved Google account')
  const savedRows: AntigravitySwitcherRow[] = (
    readOnlySystemDefault ? [] : (state?.accounts ?? streamAccounts)
  ).map((raw) => {
    const id = 'id' in raw ? raw.id : raw.accountId
    const needsReauth = profileMode && raw.needsReauth === true
    const active = profileMode ? selectedAccountId === id : activeAccountId === id
    const current = profileMode
      ? active
      : active && (selectedAccountId === null || selectedAccountId === id)
    const cachedUsage = needsReauth ? null : (cachedById.get(id)?.rateLimits ?? null)
    const label = getOptionalEmailAccountPrimaryLabel(raw, savedLabel)
    const inlineLabel = getOptionalEmailAccountInlineLabel(raw, savedLabel)
    const namedEmail = raw.email && label !== raw.email ? raw.email : null
    const statusDetail = needsReauth
      ? null
      : id === launchesUse
        ? t('accounts.antigravity.launchesUse', 'New agy launches use this account')
        : launchesUse && active
          ? t('accounts.antigravity.loginNow', "agy's login right now")
          : !active && cachedUsage?.updatedAt
            ? t('accounts.antigravity.lastReadAgo', 'Last read {{time}}', {
                time: formatTimeAgo(cachedUsage.updatedAt, t)
              })
            : null
    const detail = [namedEmail, statusDetail].filter(Boolean).join(' · ') || undefined
    return { id, label, inlineLabel, detail, active, current, needsReauth, cachedUsage }
  })
  const systemRow: AntigravitySwitcherRow = {
    id: null,
    label: systemLabel,
    inlineLabel: systemLabel,
    active: selectedAccountId === null,
    current: selectedAccountId === null,
    needsReauth: false,
    cachedUsage: null
  }
  const rows =
    profileMode && (state !== null || streamAccounts.length > 0)
      ? [systemRow, ...savedRows]
      : savedRows
  const connectedRows = profileMode ? rows.filter((row) => !row.needsReauth) : rows
  const signedOutRows = profileMode ? rows.filter((row) => row.needsReauth) : []
  const liveRow = liveAccountId ? rows.find((row) => row.id === liveAccountId) : undefined
  const activeRow = rows.find((row) => row.active)
  const billingName = antigravityChatBillingSource(
    antigravity.usageMetadata?.chatBilledMethod,
    t
  )?.name
  const fallback = liveRow?.inlineLabel ?? antigravity.usageMetadata?.account?.email
  const accountLabel = readOnlySystemDefault
    ? (billingName ?? systemLabel)
    : (billingName ??
      (profileMode
        ? ((selectedAccountId === null ? systemLabel : activeRow?.inlineLabel) ?? fallback)
        : (fallback ?? activeRow?.inlineLabel ?? state?.currentAccount?.email)) ??
      undefined)
  return { rows, connectedRows, signedOutRows, activeRow, accountLabel, changed }
}

export function AntigravityAccountCardSignedOut({
  accountLabel,
  disabled,
  onSignIn
}: {
  accountLabel: string
  disabled: boolean
  onSignIn: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const message = t(
    'accounts.claude.usageSignInMessage',
    'This account needs you to sign in again.'
  )
  return (
    <div className="flex items-center justify-between gap-3">
      <div role="status" className="flex min-w-0 items-center gap-1.5" title={message}>
        <TriangleAlert aria-hidden className="size-3.5 shrink-0 text-status-warning-text" />
        <span className="truncate text-[13px] font-medium">
          {t('auto.components.status.bar.StatusBar.signedOutAccounts', 'Signed out')}
        </span>
        <span className="sr-only">{message}</span>
      </div>
      <InlineUsageSignInAction
        accountLabel={accountLabel}
        isSigningIn={false}
        disabled={disabled}
        onSignIn={onSignIn}
        showBusyLabel
        filled
      />
    </div>
  )
}
