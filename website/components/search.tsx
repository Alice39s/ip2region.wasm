'use client'

import { useStaticSearch } from 'fumadocs-core/search/client/orama-static'
import { useI18n } from 'fumadocs-ui/contexts/i18n'
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogListItem,
  SearchDialogOverlay,
  type SharedProps,
} from 'fumadocs-ui/components/dialog/search'
import { X } from 'lucide-react'

const list = [
  'min-h-0 wrap-anywhere [&>#fd-search-list]:max-h-[min(27rem,calc(92dvh-4.5rem))]',
  '[&_code]:text-[0.8125rem]! [&_[role=option]]:wrap-anywhere',
  'max-sm:[&_[role=option]]:px-1.5 max-sm:[&_[role=option]_.prose]:ps-0',
  'max-sm:[&_[role=option]>svg]:hidden max-sm:[&_[role=none]]:hidden',
].join(' ')

export function Search(props: SharedProps) {
  const { locale } = useI18n()
  const search = useStaticSearch({ locale, from: '/api/search.json' })
  return (
    <SearchDialog {...props} {...search}>
      <SearchDialogOverlay />
      <SearchDialogContent className="top-[min(1rem,3dvh)] flex max-h-[94dvh] flex-col max-sm:w-[calc(100%-12px)] md:top-[max(3dvh,calc(50%-16rem))] md:max-h-[min(94dvh,calc(47dvh+16rem))]">
        <SearchDialogHeader className="shrink-0 max-sm:gap-[min(0.25rem,2vw)] max-sm:p-[min(0.375rem,2.5vw)] max-sm:ps-[min(0.75rem,3vw)] max-sm:[&_input]:text-base">
          <SearchDialogIcon className="max-sm:hidden" />
          <SearchDialogInput />
          <SearchDialogClose className="min-h-[44px] min-w-[44px] shrink-0 max-sm:p-0">
            <X className="size-5 sm:hidden" aria-hidden="true" />
            <span className="max-sm:hidden">Esc</span>
          </SearchDialogClose>
        </SearchDialogHeader>
        <SearchDialogList
          className={list}
          Table={({ table, onSelect }) => (
            <div className="text-sm sm:ms-3 sm:border-s sm:ps-1">
              {table.rows.map((row) => (
                <SearchDialogListItem
                  key={row.id}
                  item={row}
                  table={table}
                  onClick={() => onSelect(row)}
                  className="grid-cols-1 gap-1 rounded-md py-2 [&_.contents>*]:line-clamp-none! [&_.contents>*]:whitespace-normal! [&_.contents>*]:wrap-anywhere [&_.contents>*:first-child]:font-medium [&_.contents>*:not(:first-child)]:text-fd-muted-foreground"
                />
              ))}
            </div>
          )}
        />
      </SearchDialogContent>
    </SearchDialog>
  )
}
