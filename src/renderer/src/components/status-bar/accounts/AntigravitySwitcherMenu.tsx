import React, { useCallback, useState } from 'react'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { runWithFinally } from '@/lib/run-with-finally'
import {
  loadAntigravityAccountSwitchSessions,
  readAntigravityRunningSessionsPolicy
} from '@/lib/provider-accounts/antigravity-account-switch-prompt'
import {
  announceAntigravityAccountSwitch,
  announceAntigravityAccountSwitchFailure
} from '@/lib/provider-accounts/antigravity-account-switch-toasts'
import { selectAntigravityAccount } from '@/runtime/provider-accounts/sign-in/runtime-antigravity-accounts-client'
import { useAgyAccountList } from '@/runtime/provider-accounts/sign-in/agy-account-list-store'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import type { AccountOwner } from '@/runtime/provider-accounts/ownership/wsl-host-account-owner'
import { ACCOUNTS_SECTION_IDS } from '../../settings/accounts/accounts-search'
import { useOnLaterChange } from '../../settings/accounts/providers/use-on-later-change'
import type { AntigravityAccountTarget } from '../../../../../shared/agent-accounts/antigravity/antigravity-account-types'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { hasUsageData } from '../../../../../shared/agent-usage/display/usage-provider-windows'
import { agyProfileRoutingEnabled } from '../../../../../shared/shell/launch/agents/agy-shell-function'
import { InlineUsageSignInAction, InlineUsageSkeleton } from '../usage/InlineProviderUsage'
import { formatResetCreditExpiry } from '../usage/provider-usage-labels'
import { ProviderDetailsMenu } from '../usage/ProviderDetailsMenu'
import type { OwnerUsageRateLimits } from '../usage/use-owner-usage-rate-limits'
import { AccountSwitchSection, AccountSwitchSignedOutHeading } from './AccountSwitchList'
import { AccountSwitchRowItem } from './AccountSwitchRowItem'
import { AccountUsageGauge, AccountUsageUnavailable } from './AccountUsageGauge'
import { AntigravityUnreadUsage, antigravityUnreadStatusResolver } from './AntigravityUnreadUsage'
import { CodexResetCredits } from './CodexResetCredits'
import { getAccountOwnerKey } from './owner-account-rows'
import { appStoreActions } from '@/store/actions'
import {
  AntigravityAccountCardSignedOut,
  buildAntigravitySwitcherModel,
  resolveAntigravityTarget,
  type AntigravitySwitcherRow
} from './AntigravitySwitcherSignedOut'

const noop = (): void => {}

type AntigravitySwitcherProps = {
  antigravity: ProviderRateLimits
  ownerUsage: OwnerUsageRateLimits
  asSubmenu?: boolean
  triggerContent?: React.ReactNode
}

function isLocalDarwinDesktopHost(owner: AccountOwner, target: AntigravityAccountTarget): boolean {
  return (
    owner.target.kind === 'local' &&
    target.runtime === 'host' &&
    !isWebClientLocation() &&
    typeof window !== 'undefined' &&
    window.api?.platform?.get?.()?.platform === 'darwin'
  )
}

export function AntigravitySwitcherMenu(props: AntigravitySwitcherProps): React.JSX.Element {
  const t = useTranslate()
  const owner = props.ownerUsage.owner
  if (!owner) {
    return (
      <ProviderDetailsMenu
        provider={props.antigravity}
        asSubmenu={props.asSubmenu}
        triggerContent={props.triggerContent}
        ariaLabel={t(
          'accounts.antigravity.openSwitcherAria',
          'Open Antigravity details and account switcher'
        )}
      />
    )
  }
  const runtimeTarget = resolveAntigravityTarget(owner, props.ownerUsage)
  const targetKey = `${runtimeTarget.runtime}:${runtimeTarget.wslDistro ?? ''}`
  return (
    <AntigravitySwitcherForOwner
      {...props}
      owner={owner}
      runtimeTarget={runtimeTarget}
      key={`${getAccountOwnerKey(owner)}:${targetKey}`}
    />
  )
}

function AntigravitySwitcherForOwner({
  antigravity,
  ownerUsage,
  asSubmenu = false,
  triggerContent,
  owner,
  runtimeTarget
}: AntigravitySwitcherProps & {
  owner: AccountOwner
  runtimeTarget: AntigravityAccountTarget
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [isSwitching, setIsSwitching] = useState(false)
  const openSettingsTarget = appStoreActions.openSettingsTarget
  const openSettingsPage = appStoreActions.openSettingsPage
  const fetchInactiveAntigravityAccountUsage = appStoreActions.fetchInactiveAntigravityAccountUsage

  const targetRuntime = runtimeTarget.runtime
  const darwinUsageMenu = isLocalDarwinDesktopHost(owner, runtimeTarget)
  const streamAccounts = antigravity.usageMetadata?.unverifiableOwner
    ? []
    : (ownerUsage.rateLimits.antigravityAccounts ?? [])
  const streamActiveId = streamAccounts.find((account) => account.active)?.accountId ?? null
  const streamSelectedId = streamAccounts.find((account) => account.selected)?.accountId ?? null
  const liveAccountId = antigravity.usageMetadata?.account?.id ?? null

  const { state, activeAccountId, selectedAccountId, refresh, apply, captureSequence } =
    useAgyAccountList(owner.target, runtimeTarget, {
      follow: open,
      usageMenu: darwinUsageMenu,
      fallback: {
        liveAccountId,
        activeAccountId: streamActiveId,
        selectedAccountId: streamSelectedId
      }
    })

  // If the usage stream reports a new active account while open (e.g. WSL or remote client switch),
  // re-list once instead of overriding store state with a potentially stale stream id.
  useOnLaterChange(
    open ? streamActiveId : null,
    () => void refresh({ fresh: true, quiet: true }),
    darwinUsageMenu && !open
  )

  const handleOpenChange = useCallback(
    (nextOpen: boolean): void => {
      setOpen(nextOpen)
      if (
        nextOpen &&
        owner.target.kind === 'local' &&
        targetRuntime === 'host' &&
        !darwinUsageMenu
      ) {
        void fetchInactiveAntigravityAccountUsage()
      }
    },
    [darwinUsageMenu, fetchInactiveAntigravityAccountUsage, owner.target.kind, targetRuntime]
  )

  const openAccountSettings = useCallback((): void => {
    setOpen(false)
    openSettingsTarget({
      pane: 'accounts',
      repoId: null,
      sectionId: ACCOUNTS_SECTION_IDS.antigravity,
      hostScope: owner.target
    })
    openSettingsPage()
  }, [openSettingsPage, openSettingsTarget, owner.target])

  const handleSelectAccount = async (accountId: string | null): Promise<void> => {
    if (isSwitching) {
      return
    }
    setIsSwitching(true)
    await runWithFinally(
      async () => {
        try {
          const previous = state
          const startedAt = captureSequence()
          // Load in parallel with the switch RPC and contain chunk errors so a succeeded switch is never reported as failed.
          const sessionsPromise = loadAntigravityAccountSwitchSessions().catch((error: unknown) => {
            console.error('Failed to load Antigravity account switch session handler:', error)
            return null
          })
          const next = await selectAntigravityAccount(
            owner.target,
            runtimeTarget,
            accountId,
            readAntigravityRunningSessionsPolicy()
          )
          apply(next, startedAt)
          const sessions = await sessionsPromise
          if (
            !sessions ||
            sessions.handleRunningAntigravityTerminalsAfterSelect({
              owner: owner.target,
              target: runtimeTarget,
              previous,
              next,
              accountId
            }) !== 'handled'
          ) {
            announceAntigravityAccountSwitch(next, accountId, runtimeTarget.runtime === 'host')
          }
        } catch (cause) {
          console.error('Failed to switch Antigravity account from status bar:', cause)
          announceAntigravityAccountSwitchFailure(cause)
          void refresh({ fresh: true, quiet: true })
        }
      },
      () => {
        setIsSwitching(false)
      }
    )
  }

  const profileMode = state
    ? state.profileAccounts === true
    : targetRuntime === 'host' &&
      ((owner.target.kind === 'local' && agyProfileRoutingEnabled()) ||
        streamAccounts.some((account) => account.needsReauth))
  const readOnlySystemDefault = state
    ? state.readOnlySystemDefault === true
    : owner.target.kind === 'local' && targetRuntime === 'wsl' && agyProfileRoutingEnabled()
  const unreadStatusFor = antigravityUnreadStatusResolver(
    antigravity.usageMetadata?.unverifiableOwner
      ? undefined
      : ownerUsage.rateLimits.inactiveAntigravityReads
  )
  const { rows, connectedRows, signedOutRows, activeRow, accountLabel, changed } =
    buildAntigravitySwitcherModel({
      state,
      streamAccounts,
      activeAccountId,
      selectedAccountId,
      liveAccountId,
      antigravity,
      profileMode,
      readOnlySystemDefault,
      t
    })

  const renderRowUsage = (row: AntigravitySwitcherRow): React.ReactNode => {
    if (row.needsReauth) {
      return null
    }
    const showsLiveReading =
      row.active &&
      (row.id === null
        ? liveAccountId === null
        : liveAccountId === null || liveAccountId === row.id)
    // Chats billing Google Cloud leave the live reading without windows; the account keeps its own.
    if (showsLiveReading && !(antigravity.usageMetadata?.chatBilledMethod && row.cachedUsage)) {
      if (antigravity.status === 'fetching' && !hasUsageData(antigravity)) {
        return <InlineUsageSkeleton />
      }
      return (
        <AccountUsageGauge limits={antigravity} isFetching={antigravity.status === 'fetching'} />
      )
    }
    if (row.cachedUsage) {
      return <AccountUsageGauge limits={row.cachedUsage} isFetching={false} />
    }
    if (row.id === null) {
      return (
        <AccountUsageUnavailable
          reason={t('accounts.usageRead.notReadInactive', 'Updates when this account is active')}
        />
      )
    }
    const unread = unreadStatusFor(row.id)
    return unread === null ? null : <AntigravityUnreadUsage status={unread} />
  }

  const renderRow = (row: AntigravitySwitcherRow): React.JSX.Element => (
    <AccountSwitchRowItem
      key={row.id ?? '__system__'}
      label={row.label}
      detail={row.detail}
      active={row.active}
      paused={
        owner.wslHostDistro === null &&
        targetRuntime === 'host' &&
        row.id !== null &&
        ownerUsage.pausedAccounts?.antigravity?.has(row.id)
      }
      disabled={isSwitching || row.current}
      onSelect={(event) => {
        // Keep the menu open while switching so any running-terminal prompt stays in flow.
        event.preventDefault()
        if (row.needsReauth) {
          if (!row.current) {
            openAccountSettings()
          }
          return
        }
        if (!row.current) {
          void handleSelectAccount(row.id)
        }
      }}
      action={
        row.needsReauth ? (
          <InlineUsageSignInAction
            accountLabel={row.label}
            isSigningIn={false}
            disabled={isSwitching}
            onSignIn={openAccountSettings}
          />
        ) : undefined
      }
    >
      {renderRowUsage(row)}
    </AccountSwitchRowItem>
  )

  const resetCreditCount = antigravity.rateLimitResetCredits?.availableCount ?? 0
  const resetCreditsFooter =
    resetCreditCount > 0 ? (
      <CodexResetCredits
        unsupportedRuntime="antigravity"
        resetCreditCount={resetCreditCount}
        resetCreditExpiry={formatResetCreditExpiry(
          antigravity.rateLimitResetCredits?.nextExpiresAt,
          resetCreditCount,
          t
        )}
        canRedeemReset={false}
        isRedeemingReset={false}
        onReset={noop}
      />
    ) : null

  return (
    <ProviderDetailsMenu
      provider={antigravity}
      asSubmenu={asSubmenu}
      triggerContent={triggerContent}
      ariaLabel={t(
        'accounts.antigravity.openSwitcherAria',
        'Open Antigravity details and account switcher'
      )}
      variant="account"
      accountLabel={accountLabel}
      accountStatus={
        profileMode && activeRow?.needsReauth && activeRow.id !== null ? (
          <AntigravityAccountCardSignedOut
            accountLabel={activeRow.label}
            disabled={isSwitching}
            onSignIn={openAccountSettings}
          />
        ) : undefined
      }
      panelFooter={
        changed || resetCreditsFooter ? (
          <div className="space-y-2">
            {resetCreditsFooter}
            {changed ? (
              <p className="text-[11px] text-muted-foreground">
                {t(
                  'accounts.antigravity.changed',
                  'The native account changed. Select a saved account again before launching agy.'
                )}
              </p>
            ) : null}
          </div>
        ) : undefined
      }
      open={open}
      onOpenChange={handleOpenChange}
    >
      {rows.length > 0 ? (
        <AccountSwitchSection
          heading={t('auto.components.status.bar.AccountSwitchList.accounts', 'Accounts')}
          targets={rows}
          panelShowsActiveAccount={Boolean(accountLabel)}
          onOpenSettings={openAccountSettings}
        >
          {connectedRows.map(renderRow)}
          {signedOutRows.length > 0 ? (
            <>
              <AccountSwitchSignedOutHeading />
              {signedOutRows.map(renderRow)}
            </>
          ) : null}
        </AccountSwitchSection>
      ) : (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={openAccountSettings}>
            {t('auto.components.status.bar.StatusBar.75ded02687', 'Manage Accounts…')}
          </DropdownMenuItem>
        </>
      )}
    </ProviderDetailsMenu>
  )
}
