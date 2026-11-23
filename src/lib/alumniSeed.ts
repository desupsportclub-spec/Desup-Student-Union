/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { collection, doc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { Alumni, Cohort } from '../types';
import { invalidatePublicDataCache } from './publicDataService';

interface SeedMemberSpec {
  prefixTh: string;
  prefixEn: string;
  firstNameTh: string;
  firstNameEn: string;
  lastNameTh: string;
  lastNameEn: string;
  nicknameTh: string;
  nicknameEn: string;
  classroom: string;
  classroomM3?: string;
  publishContacts: boolean;
  seedOffset: number;
}

const COHORT_SPECS: Array<{
  id: string;
  number: number;
  nameTh: string;
  nameEn: string;
  graduationYearTH: string;
  classrooms: string[];
  mottoTh: string;
  mottoEn: string;
  coverSeed: string;
  members: SeedMemberSpec[];
}> = [
  {
    id: 'seed-cohort-12',
    number: 12,
    nameTh: 'รุ่นกาสะลองคำ',
    nameEn: 'Kasalong Kham Generation',
    graduationYearTH: '2569',
    classrooms: ['ม.3.1', 'ม.3.2', 'ม.3.3', 'ม.6.1', 'ม.6.2', 'ม.6.3'],
    mottoTh: 'พากเพียรเรียนรู้ สู่อนาคตที่ยั่งยืน',
    mottoEn: 'Diligent in learning, striving toward a sustainable future',
    coverSeed: 'desup-cohort-12',
    members: [
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'กิตติภพ', firstNameEn: 'Kittiphop', lastNameTh: 'แสงจันทร์', lastNameEn: 'Saengchan', nicknameTh: 'ภู', nicknameEn: 'Phu', classroom: 'ม.6.1', classroomM3: 'ม.3.1', publishContacts: true, seedOffset: 101 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'ชนิกานต์', firstNameEn: 'Chanikan', lastNameTh: 'รุ่งเรือง', lastNameEn: 'Rungruang', nicknameTh: 'แพรว', nicknameEn: 'Praew', classroom: 'ม.6.1', classroomM3: 'ม.3.1', publishContacts: true, seedOffset: 102 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'ณัฐดนัย', firstNameEn: 'Natdanai', lastNameTh: 'ศิริวัฒน์', lastNameEn: 'Siriwat', nicknameTh: 'ต้น', nicknameEn: 'Ton', classroom: 'ม.6.1', classroomM3: 'ม.3.2', publishContacts: false, seedOffset: 103 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'ปภาวรินท์', firstNameEn: 'Paphawarin', lastNameTh: 'ทองดี', lastNameEn: 'Thongdee', nicknameTh: 'มิ้นท์', nicknameEn: 'Mint', classroom: 'ม.3.1', classroomM3: 'ม.3.1', publishContacts: true, seedOffset: 104 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'ธนกร', firstNameEn: 'Thanakorn', lastNameTh: 'อินทร์แก้ว', lastNameEn: 'Inkaew', nicknameTh: 'เจมส์', nicknameEn: 'James', classroom: 'ม.6.2', classroomM3: 'ม.3.2', publishContacts: false, seedOffset: 105 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'นลินทิพย์', firstNameEn: 'NalinTip', lastNameTh: 'สุวรรณศรี', lastNameEn: 'Suwansri', nicknameTh: 'น้ำฟ้า', nicknameEn: 'Namfah', classroom: 'ม.6.2', classroomM3: 'ม.3.2', publishContacts: true, seedOffset: 106 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'ภานุพงศ์', firstNameEn: 'Phanuphong', lastNameTh: 'วงศ์ชัย', lastNameEn: 'Wongchai', nicknameTh: 'บีม', nicknameEn: 'Beam', classroom: 'ม.6.2', publishContacts: true, seedOffset: 107 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'วริศรา', firstNameEn: 'Warissara', lastNameTh: 'พรมมา', lastNameEn: 'Promma', nicknameTh: 'พลอย', nicknameEn: 'Ploy', classroom: 'ม.3.2', classroomM3: 'ม.3.2', publishContacts: false, seedOffset: 108 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'ศุภวิชญ์', firstNameEn: 'Suphawit', lastNameTh: 'คำมูล', lastNameEn: 'Khammun', nicknameTh: 'นิว', nicknameEn: 'New', classroom: 'ม.6.3', classroomM3: 'ม.3.3', publishContacts: true, seedOffset: 109 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'อภิชญา', firstNameEn: 'Apichaya', lastNameTh: 'ปัญญา', lastNameEn: 'Panya', nicknameTh: 'แก้ม', nicknameEn: 'Kaem', classroom: 'ม.6.3', classroomM3: 'ม.3.3', publishContacts: false, seedOffset: 110 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'อธิวัฒน์', firstNameEn: 'Athiwat', lastNameTh: 'ใจมั่น', lastNameEn: 'Jaiman', nicknameTh: 'ไบร์ท', nicknameEn: 'Bright', classroom: 'ม.6.3', publishContacts: true, seedOffset: 111 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'พิชญธิดา', firstNameEn: 'Phitchayathida', lastNameTh: 'ศรีบุญเรือง', lastNameEn: 'Sriboonruang', nicknameTh: 'ขนม', nicknameEn: 'Kanom', classroom: 'ม.3.3', classroomM3: 'ม.3.3', publishContacts: true, seedOffset: 112 },
    ],
  },
  {
    id: 'seed-cohort-11',
    number: 11,
    nameTh: 'รุ่นช่อฟ้าพะเยา',
    nameEn: 'Chofah Phayao Generation',
    graduationYearTH: '2568',
    classrooms: ['ม.3.1', 'ม.3.2', 'ม.3.3', 'ม.6.1', 'ม.6.2', 'ม.6.3'],
    mottoTh: 'สามัคคีมีวินัย ก้าวไกลด้วยปัญญา',
    mottoEn: 'United in discipline, advancing with wisdom',
    coverSeed: 'desup-cohort-11',
    members: [
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'กันตพงศ์', firstNameEn: 'Kantaphong', lastNameTh: 'มณีรัตน์', lastNameEn: 'Maneerat', nicknameTh: 'กัส', nicknameEn: 'Gus', classroom: 'ม.6.1', classroomM3: 'ม.3.1', publishContacts: true, seedOffset: 201 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'จิรัชยา', firstNameEn: 'Jiratchaya', lastNameTh: 'อุดมสุข', lastNameEn: 'Udomsuk', nicknameTh: 'จ๋า', nicknameEn: 'Ja', classroom: 'ม.6.1', classroomM3: 'ม.3.1', publishContacts: false, seedOffset: 202 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'ชญานนท์', firstNameEn: 'Chayanon', lastNameTh: 'ไชยวงศ์', lastNameEn: 'Chaiwong', nicknameTh: 'นนท์', nicknameEn: 'Non', classroom: 'ม.6.1', publishContacts: true, seedOffset: 203 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'ฑิฆัมพร', firstNameEn: 'Thikhumporn', lastNameTh: 'สวัสดิ์ผล', lastNameEn: 'Sawatphon', nicknameTh: 'ขิม', nicknameEn: 'Khim', classroom: 'ม.3.1', classroomM3: 'ม.3.1', publishContacts: true, seedOffset: 204 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'เตชินท์', firstNameEn: 'Techin', lastNameTh: 'บุญมี', lastNameEn: 'Boonmee', nicknameTh: 'เต้', nicknameEn: 'Tae', classroom: 'ม.6.2', classroomM3: 'ม.3.2', publishContacts: false, seedOffset: 205 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'ธันยพร', firstNameEn: 'Thanyaporn', lastNameTh: 'แก้วใส', lastNameEn: 'Kaewsai', nicknameTh: 'ใบเตย', nicknameEn: 'Baitoey', classroom: 'ม.6.2', classroomM3: 'ม.3.2', publishContacts: true, seedOffset: 206 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'ปรเมศวร์', firstNameEn: 'Poramet', lastNameTh: 'สายชล', lastNameEn: 'Saichon', nicknameTh: 'เมศ', nicknameEn: 'Met', classroom: 'ม.6.2', publishContacts: false, seedOffset: 207 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'พริมโรส', firstNameEn: 'Primrose', lastNameTh: 'นันทชัย', lastNameEn: 'Nanthachai', nicknameTh: 'พริม', nicknameEn: 'Prim', classroom: 'ม.3.2', classroomM3: 'ม.3.2', publishContacts: true, seedOffset: 208 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'รชต', firstNameEn: 'Rachata', lastNameTh: 'สุขเจริญ', lastNameEn: 'Sukcharoen', nicknameTh: 'ปอนด์', nicknameEn: 'Pond', classroom: 'ม.6.3', classroomM3: 'ม.3.3', publishContacts: true, seedOffset: 209 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'ศิริลักษณ์', firstNameEn: 'Sirilak', lastNameTh: 'ประเสริฐ', lastNameEn: 'Prasert', nicknameTh: 'ฟาง', nicknameEn: 'Fang', classroom: 'ม.6.3', classroomM3: 'ม.3.3', publishContacts: false, seedOffset: 210 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'สิรวิชญ์', firstNameEn: 'Sirawit', lastNameTh: 'จินดา', lastNameEn: 'Jinda', nicknameTh: 'มาร์ค', nicknameEn: 'Mark', classroom: 'ม.6.3', publishContacts: true, seedOffset: 211 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'หทัยชนก', firstNameEn: 'Hathaichanok', lastNameTh: 'โพธิ์ทอง', lastNameEn: 'Phothong', nicknameTh: 'หมิว', nicknameEn: 'Mew', classroom: 'ม.3.3', classroomM3: 'ม.3.3', publishContacts: false, seedOffset: 212 },
    ],
  },
  {
    id: 'seed-cohort-10',
    number: 10,
    nameTh: 'รุ่นภูกามยาว',
    nameEn: 'Phukamyao Generation',
    graduationYearTH: '2564',
    classrooms: ['ม.3.1', 'ม.3.2', 'ม.3.3', 'ม.6.1', 'ม.6.2', 'ม.6.3'],
    mottoTh: 'รักษ์ถิ่นฐาน สร้างสรรค์สังคม',
    mottoEn: 'Rooted in heritage, building a caring community',
    coverSeed: 'desup-cohort-10',
    members: [
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'กรวิชญ์', firstNameEn: 'Korawit', lastNameTh: 'เทียมใจ', lastNameEn: 'Thiamjai', nicknameTh: 'โอ๊ต', nicknameEn: 'Oat', classroom: 'ม.6.1', classroomM3: 'ม.3.1', publishContacts: true, seedOffset: 301 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'กัญญารัตน์', firstNameEn: 'Kanyarat', lastNameTh: 'สุทธิพงษ์', lastNameEn: 'Suthipong', nicknameTh: 'ก้อย', nicknameEn: 'Koi', classroom: 'ม.6.1', classroomM3: 'ม.3.1', publishContacts: false, seedOffset: 302 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'คณิศร', firstNameEn: 'Khanisorn', lastNameTh: 'พัฒนา', lastNameEn: 'Phatthana', nicknameTh: 'คิว', nicknameEn: 'Q', classroom: 'ม.6.1', publishContacts: true, seedOffset: 303 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'ณัฐกฤตา', firstNameEn: 'Natkritta', lastNameTh: 'เจริญผล', lastNameEn: 'Charoenphon', nicknameTh: 'ตาล', nicknameEn: 'Tan', classroom: 'ม.3.1', classroomM3: 'ม.3.1', publishContacts: true, seedOffset: 304 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'ทินกร', firstNameEn: 'Thinnakorn', lastNameTh: 'ลือชา', lastNameEn: 'Luecha', nicknameTh: 'ทิน', nicknameEn: 'Thin', classroom: 'ม.6.2', classroomM3: 'ม.3.2', publishContacts: false, seedOffset: 305 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'นภสร', firstNameEn: 'Naphatsorn', lastNameTh: 'วิชัย', lastNameEn: 'Wichai', nicknameTh: 'เบลล์', nicknameEn: 'Bell', classroom: 'ม.6.2', classroomM3: 'ม.3.2', publishContacts: true, seedOffset: 306 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'ปิยะวัฒน์', firstNameEn: 'Piyawat', lastNameTh: 'รัตนกุล', lastNameEn: 'Rattanakul', nicknameTh: 'พีท', nicknameEn: 'Pete', classroom: 'ม.6.2', publishContacts: false, seedOffset: 307 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'ภัทรวดี', firstNameEn: 'Phattharawadee', lastNameTh: 'ชมภู', lastNameEn: 'Chomphu', nicknameTh: 'ฟ้า', nicknameEn: 'Fah', classroom: 'ม.3.2', classroomM3: 'ม.3.2', publishContacts: true, seedOffset: 308 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'เมธาวี', firstNameEn: 'Methawee', lastNameTh: 'เกตุแก้ว', lastNameEn: 'Ketkaew', nicknameTh: 'แม็ค', nicknameEn: 'Mac', classroom: 'ม.6.3', classroomM3: 'ม.3.3', publishContacts: true, seedOffset: 309 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'ลลิตา', firstNameEn: 'Lalita', lastNameTh: 'พิทักษ์', lastNameEn: 'Phithak', nicknameTh: 'ลิซ', nicknameEn: 'Liz', classroom: 'ม.6.3', classroomM3: 'ม.3.3', publishContacts: false, seedOffset: 310 },
      { prefixTh: 'นาย', prefixEn: 'Mr.', firstNameTh: 'วัชรพล', firstNameEn: 'Watcharaphon', lastNameTh: 'อรุณศรี', lastNameEn: 'Arunsri', nicknameTh: 'วัช', nicknameEn: 'Wat', classroom: 'ม.6.3', publishContacts: true, seedOffset: 311 },
      { prefixTh: 'นางสาว', prefixEn: 'Ms.', firstNameTh: 'สุพิชชา', firstNameEn: 'Supitcha', lastNameTh: 'วงศ์สุวรรณ', lastNameEn: 'Wongsuwan', nicknameTh: 'น้ำ', nicknameEn: 'Nam', classroom: 'ม.3.3', classroomM3: 'ม.3.3', publishContacts: true, seedOffset: 312 },
    ],
  },
];

/**
 * เติมข้อมูลตัวอย่างทำเนียบรุ่น 3 รุ่น รุ่นละ 12 คนลง Firestore (idempotent)
 */
export async function seedSampleAlumniData(): Promise<{ cohorts: number; alumni: number }> {
  const now = new Date().toISOString();
  const batch = writeBatch(db);
  let alumniTotal = 0;

  COHORT_SPECS.forEach((spec) => {
    const cohortPayload: Omit<Cohort, 'id'> = {
      number: spec.number,
      name: { th: spec.nameTh, en: spec.nameEn },
      graduationYearTH: spec.graduationYearTH,
      classrooms: spec.classrooms,
      cover: {
        url: `https://picsum.photos/seed/${spec.coverSeed}/1200/720`,
        width: 1200,
        height: 720,
        alt: `${spec.nameTh} · รุ่นที่ ${spec.number}`,
      },
      motto: { th: spec.mottoTh, en: spec.mottoEn },
      memberCount: spec.members.length,
      published: true,
      createdAt: now,
      updatedAt: now,
    };

    batch.set(doc(db, 'cohorts', spec.id), cohortPayload);

    spec.members.forEach((member, idx) => {
      alumniTotal += 1;
      const alumniId = `seed-alumni-${spec.number}-${String(idx + 1).padStart(2, '0')}`;
      const refNum = String(idx + 1).padStart(6, '0');
      const fullNameTh = `${member.prefixTh}${member.firstNameTh} ${member.lastNameTh}`;

      const contacts = member.publishContacts
        ? {
            instagram: `@example_user_${spec.number}_${idx + 1}`,
            facebook: `https://www.facebook.com/example.user.${spec.number}.${idx + 1}`,
            ...(idx % 2 === 0 ? { line: `example_line_${spec.number}_${idx + 1}` } : {}),
            ...(idx % 3 === 0 ? { tiktok: `@example_tiktok_${spec.number}_${idx + 1}` } : {}),
          }
        : {};

      const alumniPayload: Omit<Alumni, 'id'> = {
        cohortId: spec.id,
        classroom: member.classroom,
        ...(member.classroomM3 ? { classroomM3: member.classroomM3 } : {}),
        prefix: { th: member.prefixTh, en: member.prefixEn },
        firstName: { th: member.firstNameTh, en: member.firstNameEn },
        lastName: { th: member.lastNameTh, en: member.lastNameEn },
        nickname: { th: member.nicknameTh, en: member.nicknameEn },
        photoThen: {
          url: `https://picsum.photos/seed/desup-then-${member.seedOffset}/600/800`,
          width: 600,
          height: 800,
          alt: `${fullNameTh} สมัยเรียน`,
        },
        photoNow: {
          url: `https://picsum.photos/seed/desup-now-${member.seedOffset}/600/800`,
          width: 600,
          height: 800,
          alt: `${fullNameTh} ปัจจุบัน`,
        },
        contacts,
        consent: {
          publishProfile: true,
          publishContacts: member.publishContacts,
          basis: 'admin_recorded',
          evidenceNote: 'Sample seed record',
          consentedAt: now,
        },
        status: 'approved',
        published: true,
        submittedBy: 'admin',
        referenceCode: `AL-${spec.graduationYearTH}-${refNum}`,
        createdAt: now,
        updatedAt: now,
      };

      batch.set(doc(collection(db, 'alumni'), alumniId), alumniPayload);
    });
  });

  await batch.commit();
  invalidatePublicDataCache('cohorts');
  invalidatePublicDataCache('alumni');

  return { cohorts: COHORT_SPECS.length, alumni: alumniTotal };
}
