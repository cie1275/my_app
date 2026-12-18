// app/api/generate-image/route.ts
import { NextRequest, NextResponse } from 'next/server'
import pool from '../../../lib/db'

export async function POST(request: NextRequest) {
  try {
    const accessKey = process.env.UNSPLASH_ACCESS_KEY
    if (!accessKey) {
      console.error('UNSPLASH_ACCESS_KEY is missing')
      return NextResponse.json({ error: 'Unsplash APIキーが設定されていません' }, { status: 500 })
    }

    const { style, items, userId } = await request.json()

    let gender = 'person'
    if (userId !== undefined && userId !== null && String(userId).trim() !== '') {
      try {
        const result = await pool.query(
          'SELECT gender FROM users WHERE id = $1',
          [userId]
        )
        if (result.rows.length > 0) {
          const g = result.rows[0].gender
          if (g === 'レディース') gender = 'woman'
          else if (g === 'メンズ') gender = 'man'
        }
      } catch (dbErr) {
        console.error('DB gender lookup failed (fallback to person):', dbErr)
      }
    }

    const styleDesc = Array.isArray(style) ? style.slice(0, 1).join(' ') : ''
    const itemDesc = Array.isArray(items)
      ? items.slice(0, 1).map((i: { category?: string; color?: string }) => `${i.color ?? ''} ${i.category ?? ''}`.trim()).join(' ')
      : ''

    const baseGender = gender === 'man' ? 'men fashion outfit' : gender === 'woman' ? 'women fashion outfit' : 'fashion outfit'
    const query = `${baseGender} ${styleDesc} ${itemDesc}`.trim()

    const url = `https://api.unsplash.com/photos/random?query=${encodeURIComponent(query)}&orientation=portrait`
    const res = await fetch(url, {
      headers: {
        Authorization: `Client-ID ${accessKey}`,
      },
      cache: 'no-store',
    })

    if (!res.ok) {
      const errBody = await res.text()
      console.error('Unsplash API error:', res.status, query, errBody)
      return NextResponse.json(
        { error: `画像の取得に失敗しました (${res.status})` },
        { status: 500 }
      )
    }

    const data = await res.json()
    const imageUrl = data.urls?.regular ?? data.urls?.small

    if (!imageUrl) {
      return NextResponse.json({ error: '画像が見つかりませんでした' }, { status: 404 })
    }

    const imageRes = await fetch(imageUrl, { cache: 'no-store' })
    if (!imageRes.ok) {
      console.error('Unsplash image download error:', imageRes.status, imageUrl)
      return NextResponse.json({ error: '画像データの取得に失敗しました' }, { status: 500 })
    }

    const imageBuffer = await imageRes.arrayBuffer()
    const base64 = Buffer.from(imageBuffer).toString('base64')

    return NextResponse.json({
      success: true,
      image: `data:image/jpeg;base64,${base64}`,
      credit: {
        name: data.user?.name ?? '',
        link: data.links?.html ?? '',
      },
    })
  } catch (error) {
    console.error('Unsplash error:', error)
    return NextResponse.json({ error: '画像の取得に失敗しました' }, { status: 500 })
  }
}