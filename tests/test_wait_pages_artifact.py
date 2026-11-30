import unittest
from scripts.wait_pages_artifact import visible,wait
class Visibility(unittest.TestCase):
 def test_eventual(self):
  x=iter([{"artifacts":[]},{"artifacts":[{"name":"github-pages","id":1,"expired":False}]}])
  sleeps=[];self.assertEqual(wait(lambda:next(x),sleeps.append),2);self.assertEqual(sleeps,[3])
 def test_immediate(self):
  self.assertEqual(wait(lambda:{"artifacts":[{"name":"github-pages","id":2,"expired":False}]},lambda _:self.fail("sleep")),1)
 def test_timeout(self):
  with self.assertRaises(RuntimeError):wait(lambda:{"artifacts":[]},lambda _:None,2)
 def test_wrong_name(self):
  self.assertFalse(visible([{"name":"unrelated","id":1,"expired":False}]))
 def test_expired(self):
  with self.assertRaises(ValueError):visible([{"name":"github-pages","id":1,"expired":True}])
 def test_duplicate(self):
  with self.assertRaises(ValueError):visible([{"name":"github-pages","id":1,"expired":False}]*2)
 def test_api_error(self):
  def fail():raise PermissionError("denied")
  with self.assertRaises(PermissionError):wait(fail,lambda _:self.fail("sleep"))
if __name__=="__main__":unittest.main()
