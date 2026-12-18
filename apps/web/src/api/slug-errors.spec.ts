import { describe, expect, it } from 'vitest'

import { ApiError } from './client'
import { toChineseError } from './errors'

describe('slug conflict error localization', () => {
  it('shows the explicit slug conflict message from the server', () => {
    expect(
      toChineseError(
        new ApiError('分类 Slug 已存在：media，请换一个。', 409, 'slug_conflict', {
          slug: ['分类 Slug 已存在：media，请换一个。'],
        }),
        '保存分类失败',
      ),
    ).toBe('分类 Slug 已存在：media，请换一个。')

    expect(
      toChineseError(
        new ApiError('标签 Slug 已存在：media，请换一个。', 409, 'slug_conflict'),
        '保存标签失败',
      ),
    ).toBe('标签 Slug 已存在：media，请换一个。')
  })
})
