import { isSchool, namesSchool } from './schools';

describe('isSchool', () => {
  it.each([
    'Affiliated High School of South China Normal University',
    'Shenzhen Middle School',
    'Saint Joseph Higher Secondary School',
    'HSE University Lyceum',
    'VI Liceum Ogólnokształcące im. Jana Kochanowskiego w Radomiu',
    'Mathematical Gymnasium',
    'Druga Gimnazija',
    'Moscow school number 1568',
    'National School of Physics and Math',
    'University of Toronto Schools',
    'Tudor Vianu National High School of Computer Science',
    'Ion Brătianu National College',
    'Trường THPT Chuyên Nguyễn Thị Minh Khai',
    'Trường Trung học phổ thông chuyên Thoại Ngọc Hầu',
    'MAN Insan Cendekia Serpong',
    'Etapa Colégio',
    'William Lyon Mackenzie Collegiate Institute',
    'Poisk Center for Gifted Children',
  ])('knows %s as a school', (name) => {
    expect(isSchool({ name })).toBe(true);
  });

  it.each([
    'National Research University Higher School of Economics',
    'London School of Economics and Political Science',
    'Colorado School of Mines',
    'University of Belgrade School of Electrical Engineering',
    'National Engineering School of Tunis',
    'Tunisia Polytechnic School',
    'VNU International School',
    'Scaler School of Technology',
    'Indian Institute of Technology Bombay',
    'Dhaka College',
    'Mansoura University',
  ])('knows %s as no school', (name) => {
    expect(isSchool({ name })).toBe(false);
  });

  it('takes the mark of the data over the name', () => {
    expect(isSchool({ name: 'Allameh Helli', school: true })).toBe(true);
    expect(isSchool({ name: 'USA Computing Olympiad', school: true })).toBe(true);
  });
});

describe('namesSchool', () => {
  it.each([
    'Delhi Public School R.K.Puram',
    'Moscow, school 57',
    'Phystech-Lyceum',
    'Izhevsk, EML#29',
    'GBOU Fizmatshkola 2007',
    'Гимназия №1',
    'Физматшкола 30',
    'МАОУ СОШ №61',
    'Lycée Louis-le-Grand',
    'Colegiul Național Unirea',
    'Trường THPT Chuyên Lê Quý Đôn',
    'İstanbul Atatürk Fen Lisesi',
    'III LO Gdynia',
    'SMAN 8 Jakarta',
    'IPVCE Ernesto Guevara',
    'Kendriya Vidyalaya',
    '浙江省瓯海中学',
    '서울과학고등학교',
    'Shanghai Junior Middle',
    'Moroccan Olympiads in informatics',
  ])('leaves out %s', (name) => {
    expect(namesSchool(name, null)).toBe(true);
  });

  it.each([
    'National Research University Higher School of Economics',
    'Escuela Superior de Física y Matemáticas',
    'Escuela Politécnica Nacional',
    'Scuola Normale Superiore',
    'Hochschule Darmstadt',
    'École Polytechnique',
    'Jawaharlal Nehru National College of Engineering',
    'Middle East Technical University',
    'Guru Ghasidas Vishwavidyalaya',
    'Elektronski fakultet Niš',
    'Yandex',
    'МГУ',
  ])('shows %s', (name) => {
    expect(namesSchool(name, null)).toBe(false);
  });
});
