// Builds the contact address in the browser so it never appears as plain
// text in the page source, which is what most spam scrapers read.
// Links opt in with a data-contact attribute; without JavaScript they fall
// back to their normal href (LinkedIn).
(function () {
  var address = 'moc.liamg@0221notlufarual'.split('').reverse().join('');
  var links = document.querySelectorAll('a[data-contact]');
  for (var i = 0; i < links.length; i++) {
    links[i].href = 'mailto:' + address;
    links[i].removeAttribute('target');
  }
})();
