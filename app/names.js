/* Names for the lower third. Edit them inside the app (the pencil next to a name). */
(function () {
  'use strict';
  const church = [
    'Pastor Paul Bertram', 'First Lady Lorraine Bertram',
    'Rev. David Bertram', 'Bro. Jonathan Bertram', 'Bro. Troy Castillo', 'Bro. Elijah Gerak', 'Bro. Levi Gerak',
    'Bro. Scott Gerak', 'Bro. Seth Gerak', 'Bro. John Graham', 'Bro. Cruz Moreno', 'Bro. Jeff Myrick',
    'Bro. Teddy Nicholson', 'Bro. Joel Pennison', 'Bro. Jonathan Pennison', 'Bro. Jose Pineda',
    'Sis. Briana Valdez', 'Bro. Eddie Valdez', 'Bro. Michael Ybarra',
  ];
  const guests = [
    'Evg. Victor Alba', 'Rev. Wade Bass', 'Rev. Abram Conder', 'Evg. Nathaniel Cowen', 'Bro. Michael Delgado',
    'Rev. Sam Howard', 'Evg. Timothy Lackey', 'Bishop Vaughn Morton', 'Bishop Greg Riggen', 'Missionary Victor Solano',
    'Evg. Logan Walker', 'Rev. Jeremy Wilbanks',
  ];
  let n = 0;
  const make = (group) => (name) => ({ id: 'n' + (++n), name, title: '', group });
  window.DEFAULT_NAMES = church.map(make('church')).concat(guests.map(make('guest')));
  window.NAME_GROUPS = [{ id: 'church', label: 'Our Church' }, { id: 'guest', label: 'Guests' }];
})();
