/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { doc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { SongItem } from '../types';
import { invalidatePublicDataCache } from './publicDataService';

const SAMPLE_SONGS: Array<{ id: string; data: Omit<SongItem, 'id' | 'createdAt' | 'updatedAt'> }> = [
  {
    id: 'seed-song-01',
    data: {
      title: {
        th: 'มาร์ชสาธิตม่วงทอง (เพลงสมมติตัวอย่าง)',
        en: 'DeSUP Purple & Gold March (Sample Track)',
      },
      credits: {
        th: 'คำร้อง: คณะทำงานตัวอย่าง · ทำนอง/เรียบเรียง: ฝ่ายดนตรีสากลตัวอย่าง',
        en: 'Lyrics: Sample Editorial Team · Music/Arrangement: Sample School Ensemble',
      },
      description: {
        th: 'บทเพลงตัวอย่างประจำสถาบัน ใช้สำหรับทดสอบการแสดงผลการ์ดเพลงเด่น ระบบเนื้อเพลง และสถานะเมื่อยังไม่ได้แนบลิงก์วิดีโอ YouTube',
        en: 'Sample school anthem entry created to preview the featured song showcase, lyrics accordion, and the awaiting-video state.',
      },
      lyrics: {
        th: `ม่วงทองผ่องอำไพ งามไสวคู่ฟ้าพะเยา
ร่มไทรสาธิตของเรา หลอมรวมใจเยาวชนมั่นคง

เพียรศึกษาวิชาการ สืบสานคุณธรรมนำทาง
ก้าวเดินอย่างสง่างาม เกียรติภูมิเด่นไกลนิรันดร์

(หมายเหตุ: เนื้อร้องและข้อมูลเพลงนี้เป็นข้อมูลสมมติตัวอย่างสำหรับทดสอบระบบ)`,
        en: `Purple and gold shine bright beneath the Phayao skies,
Our Demonstration School stands proud, uniting every heart.

Striving forward in knowledge, guided by integrity and grace,
Walking together with honor toward a lasting legacy.

(Note: Sample placeholder lyrics for layout and bilingual preview.)`,
      },
      category: 'anthem',
      featured: true,
      order: 1,
      published: true,
    },
  },
  {
    id: 'seed-song-02',
    data: {
      title: {
        th: 'ปณิธานกว๊านพะเยา (เพลงสมมติตัวอย่าง)',
        en: 'Spirit of Kwan Phayao (Sample Track)',
      },
      credits: {
        th: 'คำร้อง/ทำนอง: ชมรมดนตรีตัวอย่าง',
        en: 'Words & Music: Sample Music Club',
      },
      description: {
        th: 'บทเพลงตัวอย่างหมวดเพลงมหาวิทยาลัย แสดงถึงสายสัมพันธ์ระหว่างมหาวิทยาลัยพะเยากับโรงเรียนสาธิตมหาวิทยาลัยพะเยา',
        en: 'Sample university-category track celebrating the shared spirit between University of Phayao and DeSUP.',
      },
      lyrics: {
        th: `ลมหนาวพัดผ่านทิวเขา งามเงาสะท้อนผืนน้ำใส
ปณิธานสานต่อด้วยใจ ก้าวไกลสู่ปัญญาแห่งแผ่นดิน

(หมายเหตุ: เนื้อร้องสมมติตัวอย่างสำหรับทดสอบระบบ)`,
        en: `Cool mountain breezes brush across the tranquil lake,
Shared aspirations carry us forward in wisdom and service.

(Note: Sample placeholder lyrics for layout testing.)`,
      },
      category: 'university',
      featured: false,
      order: 2,
      published: true,
    },
  },
  {
    id: 'seed-song-03',
    data: {
      title: {
        th: 'ก้าวแห่งสัตตภัณฑ์ (เพลงสมมติตัวอย่าง)',
        en: 'Step of the Sevenfold Flame (Sample Track)',
      },
      credits: {
        th: 'คำร้อง: องค์การนักเรียน (ตัวอย่าง)',
        en: 'Lyrics: Student Union (Sample)',
      },
      description: {
        th: 'บทเพลงตัวอย่างหมวดเพลงองค์การนักเรียน/กิจกรรม สำหรับสร้างพลังสามัคคีในกิจกรรมรับน้องและกีฬาสีประจำปี (รายการนี้ไม่มีเนื้อเพลงและวิดีโอเพื่อทดสอบการซ่อนปุ่มเนื้อเพลง)',
        en: 'Sample organization/activity track celebrating student unity; intentionally omits lyrics and video to verify conditional UI states.',
      },
      category: 'organization',
      featured: false,
      order: 3,
      published: true,
    },
  },
];

/**
 * เติมข้อมูลเพลงสมมติ 3 เพลงลง Firestore (ไม่มีลิงก์ YouTube เพื่อทดสอบสถานะ "ยังไม่มีวิดีโอ")
 */
export async function seedSampleSongsData(): Promise<{ songs: number }> {
  const now = new Date().toISOString();
  const batch = writeBatch(db);

  SAMPLE_SONGS.forEach((item) => {
    const payload: Omit<SongItem, 'id'> = {
      ...item.data,
      createdAt: now,
      updatedAt: now,
    };
    batch.set(doc(db, 'songs', item.id), payload);
  });

  await batch.commit();
  invalidatePublicDataCache('songs');

  return { songs: SAMPLE_SONGS.length };
}
