/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { doc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { PersonItem, PersonProfile, PersonProfileConsentPrivate } from '../types';
import { computeUniqueCareerYears } from './personProfileUtils';
import { invalidatePublicDataCache } from './publicDataService';

export interface SampleAdvisorSeedRecord {
  id: string;
  person: Omit<PersonItem, 'id' | 'createdAt' | 'updatedAt'>;
  profile?: Omit<PersonProfile, 'personId' | 'updatedAt'>;
  privateConsent?: PersonProfileConsentPrivate;
}

/**
 * ข้อมูลสมมติตัวอย่าง (Fictional Sample Seed Data)
 * - ที่ปรึกษาฝ่ายครู 2 คน (1 คนมีประวัติเต็ม + ยินยอมติดต่อส่วนตัว, 1 คนไม่มีประวัติ)
 * - ที่ปรึกษาฝ่ายนักเรียน 3 คน (1 คนมีประวัติเต็ม, 1 คนมีประวัติสั้น + ไม่เปิดเผยติดต่อส่วนตัว, 1 คนไม่มีประวัติ)
 */
export const SAMPLE_ADVISOR_SEEDS: SampleAdvisorSeedRecord[] = [
  {
    id: 'seed-advisor-teacher-01',
    person: {
      name: 'อ.ตัวอย่าง กิตติคุณ',
      nameEn: 'Mr. Tuayang Kittikhun (Sample)',
      role: 'advisor',
      advisorGroup: 'teacher',
      advisorType: 'teacher',
      position: 'อาจารย์ที่ปรึกษาองค์การนักเรียนฝ่ายวิชาการและนโยบาย',
      positionEn: 'Faculty Advisor for Academic & Policy Affairs',
      headline: {
        th: 'ดูแลยุทธศาสตร์กิจกรรมพัฒนาผู้เรียนและธรรมาภิบาลองค์การนักเรียนมากว่า 6 ปีการศึกษา',
        en: 'Guiding student governance, civic dialogue, and co-curricular policy for 6 academic years.',
      },
      yearTH: '2569',
      photoUrl: 'https://picsum.photos/seed/advisor-teacher-1/480/600',
      quote: 'ภาวะผู้นำที่ดีเริ่มต้นจากการรับฟังเพื่อนร่วมชั้นด้วยใจที่เปิดกว้าง',
      quoteEn: 'Authentic leadership begins with listening generously to your peers.',
      order: 1,
      hasProfile: true,
      experienceYears: 6,
    },
    profile: {
      bio: {
        th: 'อาจารย์ประจำกลุ่มสาระการเรียนรู้สังคมศึกษา ศาสนา และวัฒนธรรม ผู้ให้คำปรึกษาด้านการบริหารโครงการและการมีส่วนร่วมของนักเรียนในโรงเรียน\n\nมุ่งเน้นการส่งเสริมกระบวนการประชาธิปไตยในโรงเรียน การเขียนโครงการอย่างเป็นระบบ และการประสานงานระหว่างองค์การนักเรียนกับฝ่ายบริหารโรงเรียน',
        en: 'Social Studies faculty mentor specializing in student governance, structured project proposals, and collaborative dialogue between student representatives and school leadership.',
      },
      quote: {
        th: 'องค์การนักเรียนคือพื้นที่ฝึกฝนพลเมืองคุณภาพของสังคมในอนาคต',
        en: 'The Student Union is a living studio for thoughtful civic leadership.',
      },
      sinceYearTH: 2564,
      career: [
        {
          id: 'c-t1-1',
          fromYearTH: 2567,
          role: { th: 'หัวหน้าคณะอาจารย์ที่ปรึกษาองค์การนักเรียน', en: 'Lead Faculty Advisor, Student Union' },
          organization: { th: 'โรงเรียนสาธิตมหาวิทยาลัยพะเยา', en: 'Demonstration School, University of Phayao' },
          description: {
            th: 'กำกับดูแลภาพรวมแผนงานประจำปี การจัดสรรงบประมาณกิจกรรม และโครงการรับฟังเสียงนักเรียน DeSUP CARE',
            en: 'Overseeing annual student union roadmaps, activity budgeting, and student feedback governance.',
          },
          highlights: [
            { th: 'ผลักดันระบบติดตามเรื่องร้องเรียนออนไลน์แบบโปร่งใส', en: 'Championed transparent online student feedback tracking' },
            { th: 'นิเทศการจัดทำธรรมนูญองค์การนักเรียนฉบับปรับปรุง', en: 'Advised the Student Union Charter revision committee' },
          ],
        },
        {
          id: 'c-t1-2',
          fromYearTH: 2564,
          toYearTH: 2566,
          role: { th: 'อาจารย์ที่ปรึกษาฝ่ายกิจกรรมพัฒนาผู้เรียน', en: 'Student Activities Mentor' },
          organization: { th: 'งานกิจการนักเรียน โรงเรียนสาธิต มพ.', en: 'Student Affairs Office, DeSUP' },
          description: {
            th: 'ให้คำปรึกษาด้านการเขียนโครงการและประเมินผลกิจกรรมจิตอาสาและค่ายผู้นำเยาวชน',
            en: 'Mentored youth leadership camps, volunteer initiatives, and post-event evaluation.',
          },
        },
      ],
      achievements: [
        {
          id: 'a-t1-1',
          title: { th: 'รางวัลครูที่ปรึกษากิจกรรมสภานักเรียนดีเด่น (ตัวอย่าง)', en: 'Outstanding Student Council Advisor Award (Sample)' },
          yearTH: 2568,
          level: 'province',
          note: { th: 'เครือข่ายส่งเสริมกิจกรรมประชาธิปไตยในสถานศึกษา จังหวัดพะเยา', en: 'Phayao School Democracy Promotion Network' },
        },
        {
          id: 'a-t1-2',
          title: { th: 'เกียรติบัตรผู้ส่งเสริมนวัตกรรมการมีส่วนร่วมของผู้เรียน (ตัวอย่าง)', en: 'Certificate in Student Participation Innovation (Sample)' },
          yearTH: 2566,
          level: 'school',
        },
      ],
      adviseOn: [
        { th: 'การเขียนโครงการและงบประมาณ', en: 'Project & Budget Planning' },
        { th: 'ระเบียบและข้อบังคับองค์การนักเรียน', en: 'Student Union Bylaws' },
        { th: 'การประสานงานกับฝ่ายบริหาร', en: 'Institutional Coordination' },
      ],
      skills: [
        { th: 'การนิเทศโครงการ', en: 'Project Supervision' },
        { th: 'กระบวนการกลุ่ม', en: 'Group Facilitation' },
        { th: 'การสื่อสารเชิงสันติ', en: 'Constructive Dialogue' },
      ],
      contacts: {
        instagram: '@example_teacher_mentor',
        facebook: 'example.teacher.advisor',
      },
      consent: {
        publishProfile: true,
        publishContacts: true,
        basis: 'admin_recorded',
        consentedAt: new Date().toISOString(),
      },
      published: true,
    },
    privateConsent: {
      evidenceNote: 'บันทึกโดยผู้ดูแลระบบเพื่อใช้เป็นข้อมูลสมมติตัวอย่าง (Seed Data)',
    },
  },
  {
    id: 'seed-advisor-teacher-02',
    person: {
      name: 'อ.สมมติ วัฒนธรรม',
      nameEn: 'Ms. Sommut Watthanatham (Sample)',
      role: 'advisor',
      advisorGroup: 'teacher',
      advisorType: 'teacher',
      position: 'อาจารย์ที่ปรึกษาฝ่ายศิลปวัฒนธรรมและอัตลักษณ์',
      positionEn: 'Faculty Advisor for Arts, Culture & Identity',
      yearTH: '2569',
      photoUrl: 'https://picsum.photos/seed/advisor-teacher-2/480/600',
      order: 2,
      hasProfile: false,
    },
  },
  {
    id: 'seed-advisor-student-01',
    person: {
      name: 'นายตัวอย่าง ใจดี',
      nameEn: 'Mr. Tuayang Jaidee (Sample)',
      role: 'advisor',
      advisorGroup: 'experienced_student',
      advisorType: 'student',
      position: 'ที่ปรึกษาฝ่ายนักเรียนผู้มีประสบการณ์ (อดีตนายกองค์การนักเรียน)',
      positionEn: 'Experienced Student Advisor (Former President)',
      grade: 'ศิษย์เก่า รุ่นที่ 10',
      gradeEn: 'Alumnus, Cohort 10',
      headline: {
        th: 'อดีตนายกองค์การนักเรียน ปีการศึกษา 2566 ผู้ริเริ่มโครงงานสืบสานอัตลักษณ์ม่วงทอง',
        en: 'Former Student Union President (2023) leading identity and digital archive initiatives.',
      },
      yearTH: '2569',
      photoUrl: 'https://picsum.photos/seed/advisor-student-1/480/600',
      quote: 'ส่งต่อประสบการณ์จากรุ่นสู่รุ่น เพื่อให้งานองค์การก้าวหน้าอย่างต่อเนื่อง',
      quoteEn: 'Passing down institutional memory so every new board starts stronger.',
      order: 3,
      hasProfile: true,
      experienceYears: 4,
    },
    profile: {
      bio: {
        th: 'ศิษย์เก่าโรงเรียนสาธิตมหาวิทยาลัยพะเยา และอดีตนายกองค์การนักเรียน ปัจจุบันร่วมทำหน้าที่เป็นที่ปรึกษาฝ่ายนักเรียนผู้มีประสบการณ์ คอยถ่ายทอดบทเรียนการทำงานภาคสนาม การวางแผนงานกีฬาสี และการบริหารทีมแกนนำรุ่นใหม่',
        en: 'DeSUP alumnus and former Student Union President supporting current student executives on event operations, sports day logistics, and team leadership.',
      },
      quote: {
        th: 'ความสำเร็จของงานหนึ่งวัน เกิดจากการเตรียมการร่วมกันของทั้งทีมตลอดทั้งเทอม',
        en: 'A single memorable event day rests on a whole semester of shared preparation.',
      },
      sinceYearTH: 2567,
      career: [
        {
          id: 'c-s1-1',
          fromYearTH: 2567,
          role: { th: 'ที่ปรึกษาฝ่ายนักเรียนผู้มีประสบการณ์', en: 'Experienced Student Advisor' },
          organization: { th: 'องค์การนักเรียน โรงเรียนสาธิต มพ.', en: 'DeSUP Student Union' },
          description: {
            th: 'ให้คำปรึกษาเชิงปฏิบัติการแก่คณะกรรมการชุดปัจจุบันในการจัดงานกีฬาสีและค่ายสานสัมพันธ์',
            en: 'Coaching current committees on major campus festivals and orientation camps.',
          },
        },
        {
          id: 'c-s1-2',
          fromYearTH: 2566,
          toYearTH: 2566,
          role: { th: 'นายกองค์การนักเรียน', en: 'President of the Student Union' },
          organization: { th: 'องค์การนักเรียน โรงเรียนสาธิต มพ.', en: 'DeSUP Student Union' },
          highlights: [
            { th: 'จัดงานสัปดาห์วิชาการและวัฒนธรรมประจำปี', en: 'Led the Annual Academic & Cultural Fair' },
            { th: 'วางระบบคลังภาพและสารสนเทศองค์การ', en: 'Initiated the Student Union media archive' },
          ],
        },
        {
          id: 'c-s1-3',
          fromYearTH: 2565,
          toYearTH: 2565,
          role: { th: 'ประธานฝ่ายประชาสัมพันธ์และโสตทัศนูปกรณ์', en: 'Head of Public Relations & Media' },
          organization: { th: 'องค์การนักเรียน โรงเรียนสาธิต มพ.', en: 'DeSUP Student Union' },
        },
      ],
      achievements: [
        {
          id: 'a-s1-1',
          title: { th: 'เยาวชนดีเด่นด้านกิจกรรมสร้างสรรค์ (ตัวอย่าง)', en: 'Outstanding Youth Leadership Recognition (Sample)' },
          yearTH: 2566,
          level: 'national',
          note: { th: 'คัดเลือกจากผลงานโครงการจิตอาสาเยาวชนภาคเหนือ', en: 'Recognized for regional youth community initiatives' },
        },
        {
          id: 'a-s1-2',
          title: { th: 'รางวัลคณะทำงานสภานักเรียนต้นแบบ (ตัวอย่าง)', en: 'Model Student Council Team Award (Sample)' },
          yearTH: 2566,
          level: 'region',
        },
      ],
      adviseOn: [
        { th: 'การบริหารทีมคณะกรรมการ', en: 'Committee Operations' },
        { th: 'การจัดงานกีฬาสีและพิธีเปิด', en: 'Sports Day & Ceremony Production' },
        { th: 'การสื่อสารภาพลักษณ์องค์กร', en: 'PR & Visual Storytelling' },
      ],
      skills: [
        { th: 'การเป็นพิธีกรและประสานเวที', en: 'Stage Direction & MC' },
        { th: 'การวางตารางงานอีเวนต์', en: 'Event Scheduling' },
        { th: 'การสื่อสารดิจิทัล', en: 'Digital Communications' },
      ],
      contacts: {
        instagram: '@example_student_advisor',
        line: 'example_line_id',
      },
      consent: {
        publishProfile: true,
        publishContacts: true,
        basis: 'self',
        consentedAt: new Date().toISOString(),
      },
      published: true,
    },
    privateConsent: {
      evidenceNote: 'ข้อมูลสมมติตัวอย่างสำหรับทดสอบประวัติฉบับเต็ม',
    },
  },
  {
    id: 'seed-advisor-student-02',
    person: {
      name: 'น.ส.สุชาดา ตัวอย่าง',
      nameEn: 'Ms. Suchada Tuayang (Sample)',
      role: 'advisor',
      advisorGroup: 'experienced_student',
      advisorType: 'student',
      position: 'ที่ปรึกษาฝ่ายการเงินและพัสดุ (ผู้มีประสบการณ์)',
      positionEn: 'Student Advisor for Finance & Logistics',
      grade: 'มัธยมศึกษาปีที่ 6/2',
      gradeEn: 'M.6/2',
      headline: {
        th: 'ให้คำปรึกษาการจัดทำบัญชีโครงการและเอกสารเบิกจ่ายกิจกรรมนักเรียน',
        en: 'Supporting transparent student project accounting and procurement.',
      },
      yearTH: '2569',
      photoUrl: 'https://picsum.photos/seed/advisor-student-2/480/600',
      order: 4,
      hasProfile: true,
      experienceYears: 2,
    },
    profile: {
      bio: {
        th: 'นักเรียนแกนนำผู้มีประสบการณ์ด้านการเงินและจัดซื้อจัดจ้างกิจกรรม ช่วยแนะนำรุ่นน้องเรื่องการทำเอกสารสรุปรายรับ-รายจ่ายและการตรวจสอบหลักฐานให้ถูกต้องตามระเบียบ',
        en: 'Experienced student coordinator advising incoming committees on clear financial reporting and transparent documentation.',
      },
      sinceYearTH: 2568,
      career: [
        {
          id: 'c-s2-1',
          fromYearTH: 2568,
          role: { th: 'ที่ปรึกษาฝ่ายการเงินและพัสดุ', en: 'Finance & Logistics Student Advisor' },
          organization: { th: 'องค์การนักเรียน โรงเรียนสาธิต มพ.', en: 'DeSUP Student Union' },
        },
        {
          id: 'c-s2-2',
          fromYearTH: 2567,
          toYearTH: 2567,
          role: { th: 'เหรัญญิกองค์การนักเรียน', en: 'Student Union Treasurer' },
          organization: { th: 'องค์การนักเรียน โรงเรียนสาธิต มพ.', en: 'DeSUP Student Union' },
        },
      ],
      achievements: [],
      adviseOn: [
        { th: 'บัญชีรายรับ–รายจ่ายโครงการ', en: 'Project Accounting' },
        { th: 'เอกสารสรุปผลการดำเนินงาน', en: 'Post-Event Financial Reports' },
      ],
      skills: [
        { th: 'การทำตารางงบประมาณ', en: 'Budget Spreadsheets' },
        { th: 'การตรวจสอบเอกสารพัสดุ', en: 'Document Verification' },
      ],
      contacts: {},
      consent: {
        publishProfile: true,
        publishContacts: false,
        basis: 'admin_recorded',
        consentedAt: new Date().toISOString(),
      },
      published: true,
    },
  },
  {
    id: 'seed-advisor-student-03',
    person: {
      name: 'นายธนกฤต สมมติ',
      nameEn: 'Mr. Thanakrit Sommut (Sample)',
      role: 'advisor',
      advisorGroup: 'experienced_student',
      advisorType: 'student',
      position: 'ที่ปรึกษาฝ่ายโสตทัศนูปกรณ์ (ผู้มีประสบการณ์)',
      positionEn: 'Student Advisor for Audio-Visual Production',
      grade: 'มัธยมศึกษาปีที่ 6/1',
      gradeEn: 'M.6/1',
      yearTH: '2569',
      photoUrl: 'https://picsum.photos/seed/advisor-student-3/480/600',
      order: 5,
      hasProfile: false,
    },
  },
];

/**
 * เติมข้อมูลที่ปรึกษาตัวอย่างทั้ง 5 รายการ (2 ฝ่ายครู + 3 ฝ่ายนักเรียน) ลง Firestore
 */
export async function seedSampleAdvisorsData(): Promise<{
  advisors: number;
  profiles: number;
}> {
  const now = new Date().toISOString();
  const batch = writeBatch(db);
  let profileCount = 0;

  for (const item of SAMPLE_ADVISOR_SEEDS) {
    const computedYears = item.profile?.career
      ? computeUniqueCareerYears(item.profile.career)
      : item.person.experienceYears;

    const personPayload: Omit<PersonItem, 'id'> = {
      ...item.person,
      hasProfile: Boolean(item.profile && item.person.hasProfile),
      experienceYears: computedYears || item.person.experienceYears,
      createdAt: now,
      updatedAt: now,
    };

    batch.set(doc(db, 'people', item.id), personPayload);

    if (item.profile) {
      const profilePayload: PersonProfile = {
        ...item.profile,
        personId: item.id,
        contacts: item.profile.consent.publishContacts ? item.profile.contacts || {} : {},
        updatedAt: now,
      };
      batch.set(doc(db, 'peopleProfiles', item.id), profilePayload);
      profileCount++;

      if (item.privateConsent) {
        batch.set(
          doc(db, 'peopleProfiles', item.id, 'private', 'consent'),
          item.privateConsent
        );
      }
    }
  }

  await batch.commit();
  invalidatePublicDataCache('people');
  invalidatePublicDataCache('peopleProfiles');

  return {
    advisors: SAMPLE_ADVISOR_SEEDS.length,
    profiles: profileCount,
  };
}
